// 내 도메인 메일함: Gmail 없이 Audest 에서 받고 · 읽고 · 답장한다.
// 받는 길: 도메인 MX → Cloudflare Email Routing → 우리 Worker(audest-mail) → POST api.audest.kr/mail/inbound → 여기.
// 메일은 주인과 워크스페이스 멤버만 본다. 사이트 관리자도 손님 메일은 볼 수 없다.
import { createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import PostalMime from "postal-mime";
import { db, t, eq, and, or, desc, inArray, ilike, lt, ne, sql, count } from "@aude/db";
import { cf } from "./cloudflare";
import { env, apiUrl } from "./env";
import { safeEqual } from "./security";
import { zoneAccess, enableMailRouting, type ZoneRow, type DnsRec } from "./zones";
import { setupSending, deliver } from "./mailSend";
import { wsAccess } from "./workspaces";
import { once } from "./notices";

type U = { id: string; role?: string };
export type Folder = "inbox" | "sent" | "spam" | "trash";
export const MAIL_LIMITS = { boxes: 20, zoneMb: 500, inMb: 20, outMb: 15 } as const;
const WORKER = "audest-mail", MB = 1048576;
const dir = () => path.join(path.resolve(process.env.STORAGE_DIR ?? "data/storage"), "mail");
const fileOf = (id: string) => path.join(dir(), id.slice(0, 2), id);
const gone = () => new Error("찾을 수 없어요.");

// ───── 권한 ─────
/** 관리자 권한으로는 열리지 않게 role 을 보지 않는다 */
async function mailZone(zoneId: string, user: U): Promise<ZoneRow> {
  const z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, zoneId) });
  if (!z) throw gone();
  if (z.ownerId !== user.id) { if (!z.workspaceId) throw gone(); await wsAccess(z.workspaceId, { id: user.id }, "MEMBER"); }
  return z;
}
async function boxOf(boxId: string, user: U) {
  const box = await db.query.mailBoxes.findFirst({ where: eq(t.mailBoxes.id, boxId) }); if (!box) throw gone();
  return { box, zone: await mailZone(box.zoneId, user) };
}
async function messageOf(id: string, user: U) {
  const m = await db.query.mailMessages.findFirst({ where: eq(t.mailMessages.id, id) }); if (!m) throw gone();
  return { m, ...(await boxOf(m.boxId, user)) };
}

// ───── 메일함 ─────
export async function listBoxes(user: U) {
  const ws = await db.select({ id: t.workspaceMembers.workspaceId }).from(t.workspaceMembers).where(and(eq(t.workspaceMembers.userId, user.id), inArray(t.workspaceMembers.role, ["OWNER", "ADMIN", "MEMBER"])));
  const zones = await db.select().from(t.dnsZones).where(or(eq(t.dnsZones.ownerId, user.id), ws.length ? inArray(t.dnsZones.workspaceId, ws.map((w) => w.id)) : undefined));
  const ready = zones.filter((z) => z.status === "ACTIVE" && z.cfZoneId && !z.extras.customNs).map((z) => ({ id: z.id, name: z.name }));
  if (!zones.length) return { zones: ready, boxes: [] };
  const boxes = await db.select({ id: t.mailBoxes.id, zoneId: t.mailBoxes.zoneId, local: t.mailBoxes.local, name: t.mailBoxes.name, signature: t.mailBoxes.signature, autoReply: t.mailBoxes.autoReply, unread: sql<number>`(select count(*)::int from mail_messages m where m.box_id = ${t.mailBoxes.id} and m.folder = 'inbox' and not m.read)` })
    .from(t.mailBoxes).where(inArray(t.mailBoxes.zoneId, zones.map((z) => z.id))).orderBy(t.mailBoxes.createdAt);
  return { zones: ready, boxes: boxes.map((b) => ({ ...b, address: `${b.local}@${zones.find((z) => z.id === b.zoneId)!.name}` })) };
}
const key = () => createHmac("sha256", env("ENCRYPTION_KEY")).update("mail-inbound").digest("hex");
export const inboundKeyOk = (k: string) => safeEqual(k, key());
/** 받은 메일을 그대로 우리 서버로 넘기는 작은 프로그램. 주소가 없으면 보낸 사람에게 되돌린다 */
const SCRIPT = `export default { async email(m, env) {
  if (m.rawSize > ${MAIL_LIMITS.inMb * MB}) return m.setReject("Message too large");
  const r = await fetch(env.URL, { method: "POST", headers: { "x-mail-key": env.KEY, "x-mail-to": m.to, "x-mail-from": encodeURIComponent(m.from), "content-type": "message/rfc822" }, body: await new Response(m.raw).arrayBuffer() });
  if (r.status === 404) return m.setReject("No such mailbox");
  if (r.status === 507) return m.setReject("Mailbox is full");
  if (!r.ok) throw new Error("temporary failure " + r.status);
} };`;
async function ensureWorker() {
  const f = new FormData();
  f.set("metadata", new Blob([JSON.stringify({ main_module: "w.js", compatibility_date: "2026-01-01", bindings: [{ type: "secret_text", name: "KEY", text: key() }, { type: "plain_text", name: "URL", text: apiUrl("/mail/inbound") }] })], { type: "application/json" }));
  f.set("w.js", new Blob([SCRIPT], { type: "application/javascript+module" }), "w.js");
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env("CF_ACCOUNT_ID")}/workers/scripts/${WORKER}`, { method: "PUT", headers: { Authorization: `Bearer ${env("CF_API_TOKEN")}` }, body: f, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error("메일 받기를 준비하지 못했어요. 잠시 뒤 다시 해 주세요.");
}
type Rule = { id: string; matchers: { type: string; value?: string }[] };
/** local 이 "*" 이면 나머지 주소를 모두 받는다 */
export async function createBox(zoneId: string, user: U, rawLocal: string, name: string) {
  await mailZone(zoneId, user); const z = await zoneAccess(zoneId, { id: user.id }, true);
  if (z.status !== "ACTIVE" || !z.cfZoneId || z.extras.customNs) throw new Error("네임서버를 바꾼 뒤에 쓸 수 있어요.");
  const local = rawLocal.trim().toLowerCase().replace(/@.*$/, "");
  if (local !== "*" && !/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/.test(local)) throw new Error("주소는 영문, 숫자, . - _ 로 적어 주세요.");
  const have = await db.select({ local: t.mailBoxes.local }).from(t.mailBoxes).where(eq(t.mailBoxes.zoneId, zoneId));
  if (have.some((b) => b.local === local)) throw new Error("이미 있는 주소예요."); if (have.length >= MAIL_LIMITS.boxes) throw new Error(`메일함은 ${MAIL_LIMITS.boxes}개까지 만들 수 있어요.`);
  const addr = `${local}@${z.name}`, base = `/zones/${z.cfZoneId}/email/routing`;
  await enableMailRouting(zoneId, { id: user.id });
  if (local !== "*" && (await cf<Rule[]>("GET", `${base}/rules`).catch(() => [])).some((r) => r.matchers.some((m) => m.type === "literal" && m.value === addr))) throw new Error("이 주소는 다른 메일로 전달하고 있어요. 전달을 먼저 지워 주세요.");
  await ensureWorker();
  const action = [{ type: "worker", value: [WORKER] }];
  let ruleId: string | null = null;
  if (local === "*") await cf("PUT", `${base}/rules/catch_all`, { enabled: true, matchers: [{ type: "all" }], actions: action });
  else ruleId = (await cf<{ id: string }>("POST", `${base}/rules`, { name: `Audest ${addr}`, enabled: true, matchers: [{ type: "literal", field: "to", value: addr }], actions: action })).id;
  const [b] = await db.insert(t.mailBoxes).values({ zoneId, local, name: name.trim().slice(0, 60) || z.name, ruleId }).returning();
  await setupSending(zoneId, { id: user.id }).catch(() => undefined);
  return { id: b!.id };
}
export async function updateBox(boxId: string, user: U, p: { name?: string; signature?: string; autoReply?: string | null }) {
  const { box } = await boxOf(boxId, user);
  await db.update(t.mailBoxes).set({ name: p.name === undefined ? box.name : p.name.trim().slice(0, 60) || box.name, signature: p.signature === undefined ? box.signature : p.signature.slice(0, 1000), autoReply: p.autoReply === undefined ? box.autoReply : p.autoReply?.trim().slice(0, 2000) || null }).where(eq(t.mailBoxes.id, boxId));
}
export async function deleteBox(boxId: string, user: U) {
  const { box, zone } = await boxOf(boxId, user); await zoneAccess(zone.id, { id: user.id }, true);
  if (zone.cfZoneId) {
    if (box.local === "*") await cf("PUT", `/zones/${zone.cfZoneId}/email/routing/rules/catch_all`, { enabled: false, matchers: [{ type: "all" }], actions: [{ type: "drop" }] }).catch(() => undefined);
    else if (box.ruleId) await cf("DELETE", `/zones/${zone.cfZoneId}/email/routing/rules/${box.ruleId}`).catch(() => undefined);
  }
  const files = await filesOf(eq(t.mailMessages.boxId, boxId));
  await db.delete(t.mailBoxes).where(eq(t.mailBoxes.id, boxId)); await wipe(files);
}
const filesOf = async (cond: ReturnType<typeof eq>) => (await db.select({ a: t.mailMessages.files }).from(t.mailMessages).where(cond)).flatMap((m) => m.a.map((f) => f.id));
const wipe = async (ids: string[]) => { for (const id of ids) await rm(fileOf(id), { force: true }).catch(() => undefined); };

// ───── 받기 ─────
type FileMeta = { id: string; name: string; type: string; size: number; cid?: string };
async function store(list: { name: string; type: string; data: Buffer; cid?: string }[]): Promise<FileMeta[]> {
  const out: FileMeta[] = [];
  for (const f of list) { const id = randomUUID(), p = fileOf(id); await mkdir(path.dirname(p), { recursive: true }); await writeFile(p, f.data); out.push({ id, name: f.name.replace(/[\u0000-\u001f/\\]/g, "_").slice(0, 200) || "파일", type: f.type.slice(0, 100), size: f.data.length, cid: f.cid }); }
  return out;
}
/** 메일 검사 결과. 맨 앞(우리 쪽 서버가 붙인) 것만 믿는다 */
function suspicious(headers: { key: string; value: string }[]): boolean {
  const a = headers.find((h) => h.key === "authentication-results")?.value.toLowerCase() ?? "";
  if (!a.startsWith("mx.cloudflare.net")) return false;
  return /dmarc=fail/.test(a) || (/spf=(fail|softfail)/.test(a) && !/dkim=pass/.test(a));
}
export async function receiveMail(raw: Buffer, rcpt: string, envFrom: string): Promise<"ok" | "none" | "full"> {
  // 회사 주소(support@audest.kr 등)는 관리자 받은 메일함으로
  { const site = await import("./adminMail"); if (site.isSiteMail(rcpt)) return site.receiveSiteMail(raw, rcpt, envFrom); }
  const m = /^(.+)@([^@]+)$/.exec(rcpt.trim().toLowerCase()); if (!m) return "none";
  const zone = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, m[2]!) }); if (!zone) return "none";
  const boxes = await db.select().from(t.mailBoxes).where(eq(t.mailBoxes.zoneId, zone.id)), local = m[1]!;
  const box = boxes.find((b) => b.local === local) ?? boxes.find((b) => b.local === local.replace(/\+.*$/, "")) ?? boxes.find((b) => b.local === "*"); if (!box) return "none";
  const [used] = await db.select({ n: sql<string>`coalesce(sum(${t.mailMessages.size}), 0)` }).from(t.mailMessages).innerJoin(t.mailBoxes, eq(t.mailBoxes.id, t.mailMessages.boxId)).where(eq(t.mailBoxes.zoneId, zone.id));
  if (Number(used?.n ?? 0) + raw.length > MAIL_LIMITS.zoneMb * MB) return "full";
  const p = await PostalMime.parse(raw, { attachmentEncoding: "arraybuffer", maxNestingDepth: 50 }), mid = p.messageId?.slice(0, 500) ?? null;
  // 같은 메일이 다시 오면(재시도) 한 번만 저장한다
  if (mid && await db.query.mailMessages.findFirst({ where: and(eq(t.mailMessages.boxId, box.id), eq(t.mailMessages.messageId, mid), ne(t.mailMessages.folder, "sent")), columns: { id: true } })) return "ok";
  const from = p.from?.address?.toLowerCase() || envFrom.toLowerCase(), spam = suspicious(p.headers);
  const files = await store(p.attachments.slice(0, 50).map((a) => ({ name: a.filename ?? "파일", type: a.mimeType, data: Buffer.from(a.content as ArrayBuffer), cid: a.contentId?.replace(/^<|>$/g, "") })));
  const text = (p.text ?? (p.html ?? "").replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[ \t]+/g, " ")).slice(0, 500_000);
  await db.insert(t.mailMessages).values({ boxId: box.id, folder: spam ? "spam" : "inbox", fromAddr: from.slice(0, 320), fromName: p.from?.name?.slice(0, 200) || null, toAddr: (p.to ?? []).map((x) => x.address).filter(Boolean).join(", ").slice(0, 2000) || rcpt, cc: (p.cc ?? []).map((x) => x.address).filter(Boolean).join(", ").slice(0, 2000) || null, replyTo: p.replyTo?.[0]?.address?.slice(0, 320) ?? null, subject: (p.subject ?? "").slice(0, 500) || "(제목 없음)", text, html: p.html?.slice(0, 1_000_000) ?? null, messageId: mid, refs: p.references?.slice(0, 4000) ?? null, files, size: raw.length });
  if (!spam) void autoReply(box, zone, p, from).catch((e) => console.error("[mailbox]", e instanceof Error ? e.message : e));
  return "ok";
}
/** 자동 답장: 자동 메일 · 단체 메일에는 하지 않고, 한 사람에게 하루 한 번만 (서로 끝없이 답하지 않게) */
async function autoReply(box: typeof t.mailBoxes.$inferSelect, zone: ZoneRow, p: { headers: { key: string; value: string }[]; subject?: string; messageId?: string }, from: string) {
  const h = (k: string) => p.headers.find((x) => x.key === k)?.value.toLowerCase() ?? "";
  if (!box.autoReply || box.local === "*" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(from) || from.endsWith(`@${zone.name}`) || /^(no-?reply|mailer-daemon|postmaster|bounce)/.test(from) || (h("auto-submitted") && h("auto-submitted") !== "no") || /bulk|list|junk/.test(h("precedence")) || h("list-id") || h("list-unsubscribe")) return;
  if (!(await once(`mail-auto:${box.id}:${from}:${new Date().toISOString().slice(0, 10)}`))) return;
  await deliver(zone, zone.ownerId, { local: box.local, name: box.name, to: [from], subject: `Re: ${p.subject ?? ""}`.slice(0, 200), text: box.autoReply, inReplyTo: p.messageId, headers: { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" } });
}

// ───── 읽기 ─────
export async function listMessages(user: U, boxId: string, folder: Folder | "star", o: { q?: string; before?: string } = {}) {
  await boxOf(boxId, user); const like = o.q ? `%${o.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const rows = await db.select({ id: t.mailMessages.id, folder: t.mailMessages.folder, fromAddr: t.mailMessages.fromAddr, fromName: t.mailMessages.fromName, toAddr: t.mailMessages.toAddr, subject: t.mailMessages.subject, preview: sql<string>`left(regexp_replace(${t.mailMessages.text}, '\\s+', ' ', 'g'), 120)`, read: t.mailMessages.read, star: t.mailMessages.star, files: sql<number>`jsonb_array_length(${t.mailMessages.files})::int`, createdAt: t.mailMessages.createdAt }).from(t.mailMessages)
    .where(and(eq(t.mailMessages.boxId, boxId), folder === "star" ? and(eq(t.mailMessages.star, true), ne(t.mailMessages.folder, "trash")) : eq(t.mailMessages.folder, folder), like ? or(ilike(t.mailMessages.subject, like), ilike(t.mailMessages.text, like), ilike(t.mailMessages.fromAddr, like), ilike(t.mailMessages.fromName, like), ilike(t.mailMessages.toAddr, like)) : undefined, o.before ? lt(t.mailMessages.createdAt, new Date(o.before)) : undefined)).orderBy(desc(t.mailMessages.createdAt)).limit(51);
  return { messages: rows.slice(0, 50), more: rows.length > 50 };
}
export async function readMessage(user: U, id: string) {
  const { m } = await messageOf(id, user);
  if (!m.read) await db.update(t.mailMessages).set({ read: true }).where(eq(t.mailMessages.id, id));
  // 본문 안의 그림(cid:)은 작은 것만 본문에 넣어 준다
  let html = m.html;
  if (html) for (const f of m.files) if (f.cid && f.size < MB && /^image\/(png|jpe?g|gif|webp)$/.test(f.type) && html.includes(`cid:${f.cid}`)) { const d = await readFile(fileOf(f.id)).catch(() => null); if (d) html = html.split(`cid:${f.cid}`).join(`data:${f.type};base64,${d.toString("base64")}`); }
  return { id: m.id, folder: m.folder, fromAddr: m.fromAddr, fromName: m.fromName, toAddr: m.toAddr, cc: m.cc, replyTo: m.replyTo, subject: m.subject, text: m.text, html, star: m.star, createdAt: m.createdAt, files: m.files.map((f, i) => ({ i, name: f.name, size: f.size })) };
}
export async function mailFile(user: U, id: string, i: number) {
  const { m } = await messageOf(id, user), f = m.files[i]; if (!f) throw gone();
  return { name: f.name, data: await readFile(fileOf(f.id)).catch(() => { throw gone(); }) };
}
/** 여러 통을 한 번에: 읽음 · 별표 · 옮기기 · 완전히 지우기 */
export async function changeMessages(user: U, boxId: string, ids: string[], p: { read?: boolean; star?: boolean; folder?: "inbox" | "spam" | "trash"; erase?: boolean }) {
  await boxOf(boxId, user); if (!ids.length) return;
  const cond = and(eq(t.mailMessages.boxId, boxId), inArray(t.mailMessages.id, ids.slice(0, 200)))!;
  if (p.erase) { const files = await filesOf(and(cond, eq(t.mailMessages.folder, "trash"))!); await db.delete(t.mailMessages).where(and(cond, eq(t.mailMessages.folder, "trash"))); return wipe(files); }
  await db.update(t.mailMessages).set({ ...(p.read !== undefined ? { read: p.read } : {}), ...(p.star !== undefined ? { star: p.star } : {}), ...(p.folder ? { folder: p.folder, trashedAt: p.folder === "trash" ? new Date() : null } : {}) }).where(cond);
}

// ───── 보내기 ─────
export async function sendFromBox(user: U, boxId: string, b: { to: string; cc?: string; subject: string; text: string; replyId?: string; files?: { name: string; type: string; data: string }[] }) {
  const { box, zone } = await boxOf(boxId, user); if (box.local === "*") throw new Error("보낼 주소를 만들어 주세요.");
  const list = (s?: string) => [...new Set((s ?? "").split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean))], to = list(b.to), cc = list(b.cc);
  const files = (b.files ?? []).slice(0, 20).map((f) => ({ name: f.name, type: f.type || "application/octet-stream", data: Buffer.from(f.data, "base64") })), size = files.reduce((n, f) => n + f.data.length, 0);
  if (size > MAIL_LIMITS.outMb * MB) throw new Error(`첨부 파일은 모두 ${MAIL_LIMITS.outMb}MB까지예요.`);
  const orig = b.replyId ? (await messageOf(b.replyId, user)).m : null; if (orig && orig.boxId !== boxId) throw gone();
  const text = b.text + (box.signature ? `\n\n-- \n${box.signature}` : "");
  const refs = orig?.messageId ? `${orig.refs ?? ""} ${orig.messageId}`.trim() : undefined;
  const messageId = await deliver(zone, user.id, { local: box.local, name: box.name, to, cc, subject: b.subject, text, inReplyTo: orig?.messageId ?? undefined, references: refs, attachments: files.map((f) => ({ filename: f.name, contentType: f.type, content: f.data })) });
  await db.insert(t.mailMessages).values({ boxId, folder: "sent", fromAddr: `${box.local}@${zone.name}`, fromName: box.name, toAddr: to.join(", "), cc: cc.join(", ") || null, subject: b.subject.slice(0, 500) || "(제목 없음)", text, messageId, refs: refs ?? null, read: true, files: await store(files), size: size + Buffer.byteLength(text) });
}

// ───── 다른 메일 서비스 쓰기 ─────
export const MAIL_PROVIDERS = {
  google: { name: "Google Workspace", mx: () => [["smtp.google.com", 1]], spf: "include:_spf.google.com" },
  microsoft: { name: "Microsoft 365", mx: (d: string) => [[`${d.replace(/\./g, "-")}.mail.protection.outlook.com`, 0]], spf: "include:spf.protection.outlook.com" },
  naver: { name: "네이버웍스", mx: () => [["kr1-aspmx1.worksmobile.com", 10], ["kr1-aspmx2.worksmobile.com", 20]], spf: "include:spf.worksmobile.com" },
  zoho: { name: "Zoho Mail", mx: () => [["mx.zoho.com", 10], ["mx2.zoho.com", 20], ["mx3.zoho.com", 50]], spf: "include:zohomail.com" },
} as const satisfies Record<string, { name: string; mx: (d: string) => (string | number)[][]; spf: string }>;
/** MX 를 그 서비스로 바꾸고 SPF 에 더한다 */
export async function useProvider(zoneId: string, user: U, id: keyof typeof MAIL_PROVIDERS) {
  const z = await zoneAccess(zoneId, user, true), p = MAIL_PROVIDERS[id]; if (!z.cfZoneId) throw new Error("이 도메인은 아직 준비 중이에요.");
  if ((await db.select({ n: count() }).from(t.mailBoxes).where(eq(t.mailBoxes.zoneId, zoneId)))[0]!.n) throw new Error("Audest 메일함을 먼저 지워 주세요.");
  const base = `/zones/${z.cfZoneId}`;
  await cf("POST", `${base}/email/routing/disable`).catch(() => undefined);
  const recs = await cf<DnsRec[]>("GET", `${base}/dns_records?per_page=500`);
  for (const r of recs.filter((r) => r.type === "MX" && r.name === z.name)) await cf("DELETE", `${base}/dns_records/${r.id}`);
  for (const [host, priority] of p.mx(z.name)) await cf("POST", `${base}/dns_records`, { type: "MX", name: z.name, content: host, priority, ttl: 1 });
  const spf = recs.find((r) => r.type === "TXT" && r.name === z.name && /^"?v=spf1/i.test(r.content)), cur = spf?.content.replace(/^"|"$/g, "") ?? "";
  if (!spf || cur.trim() === "v=spf1 -all") { const content = `v=spf1 ${p.spf} ~all`; if (spf) await cf("PATCH", `${base}/dns_records/${spf.id}`, { content }); else await cf("POST", `${base}/dns_records`, { type: "TXT", name: z.name, content, ttl: 1 }); }
  else if (!cur.includes(p.spf)) await cf("PATCH", `${base}/dns_records/${spf.id}`, { content: cur.replace(/^v=spf1/i, `v=spf1 ${p.spf}`) });
  if (id === "microsoft" && !recs.some((r) => r.name === `autodiscover.${z.name}`)) await cf("POST", `${base}/dns_records`, { type: "CNAME", name: `autodiscover.${z.name}`, content: "autodiscover.outlook.com", proxied: false, ttl: 1 });
}

/** 공개 API: 내 도메인 주소로 보내기 */
export async function sendByApi(userId: string, b: { from: string; name?: string; to: string[]; subject: string; text?: string; html?: string; replyTo?: string }) {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(b.from.trim().toLowerCase()); if (!m) throw new Error("보내는 주소를 확인해 주세요.");
  const z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, m[2]!) }); if (!z) throw new Error("내 도메인이 아니에요.");
  await mailZone(z.id, { id: userId }).catch(() => { throw new Error("내 도메인이 아니에요."); });
  if (!b.text && !b.html) throw new Error("내용이 없어요.");
  return { id: await deliver(z, userId, { local: m[1]!, name: b.name, to: b.to, subject: b.subject, text: b.text ?? "", html: b.html, replyTo: b.replyTo }) };
}
/** 워커: 휴지통과 스팸은 30일 뒤 지운다 */
export async function cleanMail() {
  const old = new Date(Date.now() - 30 * 86_400_000), cond = or(and(eq(t.mailMessages.folder, "trash"), lt(t.mailMessages.trashedAt, old)), and(eq(t.mailMessages.folder, "spam"), lt(t.mailMessages.createdAt, old)))!;
  const files = await filesOf(cond); await db.delete(t.mailMessages).where(cond); await wipe(files);
}
/** 탈퇴: 내 도메인의 메일과 첨부 파일을 지운다 */
export async function deleteMailOf(userId: string) {
  const zones = await db.select({ id: t.dnsZones.id }).from(t.dnsZones).where(eq(t.dnsZones.ownerId, userId)); if (!zones.length) return;
  for (const b of await db.select({ id: t.mailBoxes.id }).from(t.mailBoxes).where(inArray(t.mailBoxes.zoneId, zones.map((z) => z.id)))) { const f = await filesOf(eq(t.mailMessages.boxId, b.id)); await db.delete(t.mailBoxes).where(eq(t.mailBoxes.id, b.id)); await wipe(f); }
}
