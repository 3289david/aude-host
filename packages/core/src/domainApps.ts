// 도메인 부가 서비스: 짧은 주소 · 문의 폼 · 사이트 검사 · 점검 화면
import http from "node:http";
import tls from "node:tls";
import { db, t, eq, and, desc, gte, inArray, sql } from "@aude/db";
import { cf } from "./cloudflare";
import { siteTarget } from "./edge";
import { domainUrl } from "./env";
import { hostTaken, HOST_RE } from "./hostnames";
import { sendMail, escapeHtml, button } from "./mail";
import { assertPublicHost, assertPublicUrl } from "./netGuard";
import { ownDomains } from "./sites";
import { once } from "./notices";
import { wsAccess } from "./workspaces";
import { zoneAccess, type DnsRec, type ZoneRow } from "./zones";

type U = { id: string; role?: string };
/** 링크와 폼처럼 설정이 아닌 내용을 다루는 일. 보기만 하는 사람은 할 수 없다 (문의에는 손님의 개인정보가 있다) */
async function member(zoneId: string, user: U): Promise<ZoneRow> {
  const z = await zoneAccess(zoneId, user);
  if (z.ownerId !== user.id && user.role !== "ADMIN") await wsAccess(z.workspaceId!, user, "MEMBER");
  if (!z.purchased && !z.verifiedAt) throw new Error("먼저 도메인의 주인인지 확인해 주세요.");
  return z;
}
const today = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

// ───── 짧은 주소 ─────
export const MAX_LINKS = 500;
export async function linksOf(zoneId: string, user: U) {
  const z = await member(zoneId, user), host = await db.query.linkHosts.findFirst({ where: eq(t.linkHosts.zoneId, z.id) });
  const links = await db.select().from(t.domainLinks).where(eq(t.domainLinks.zoneId, z.id)).orderBy(desc(t.domainLinks.createdAt));
  const since = today(new Date(Date.now() - 13 * 86_400_000));
  const days = links.length ? await db.select().from(t.linkDays).where(and(inArray(t.linkDays.linkId, links.map((l) => l.id)), gte(t.linkDays.day, since))) : [];
  const axis = Array.from({ length: 14 }, (_, i) => today(new Date(Date.now() - (13 - i) * 86_400_000)));
  return { host: host?.hostname ?? null, links: links.map((l) => ({ id: l.id, slug: l.slug, url: l.url, clicks: l.clicks, lastAt: l.lastAt, days: axis.map((d) => days.find((x) => x.linkId === l.id && x.day === d)?.clicks ?? 0) })) };
}
/** 짧은 주소가 열릴 이름(go.내도메인)을 만든다 */
export async function openLinkHost(zoneId: string, user: U, sub: string) {
  const z = await zoneAccess(zoneId, user, true); if (!z.cfZoneId || z.status !== "ACTIVE") throw new Error("네임서버를 연결한 뒤에 쓸 수 있어요.");
  const name = sub.trim().toLowerCase(), hostname = `${name}.${z.name}`; if (!name || name === "@" || !HOST_RE.test(hostname)) throw new Error("앞에 붙일 이름을 영문, 숫자, -로 적어 주세요.");
  if (await db.query.linkHosts.findFirst({ where: eq(t.linkHosts.zoneId, z.id) })) throw new Error("이미 짧은 주소를 쓰고 있어요.");
  if (await hostTaken(hostname)) throw new Error("이미 다른 서버나 사이트에 연결된 주소예요.");
  const target = siteTarget();
  if ((await cf<DnsRec[]>("GET", `/zones/${z.cfZoneId}/dns_records?name=${encodeURIComponent(hostname)}&per_page=100`)).some((r) => ["A", "AAAA", "CNAME"].includes(r.type))) throw new Error(`${hostname} 에 이미 DNS 레코드가 있어요. 다른 이름을 적어 주세요.`);
  const [row] = await db.insert(t.linkHosts).values({ zoneId: z.id, hostname }).onConflictDoNothing().returning(); if (!row) throw new Error("이미 쓰고 있는 주소예요.");
  try { const r = await cf<{ id: string }>("POST", `/zones/${z.cfZoneId}/dns_records`, { type: "CNAME", name: hostname, content: target, proxied: true, ttl: 1, comment: "Audest 짧은 주소 (자동)" }); await db.update(t.linkHosts).set({ recordId: r.id }).where(eq(t.linkHosts.zoneId, z.id)); }
  catch (e) { await db.delete(t.linkHosts).where(eq(t.linkHosts.zoneId, z.id)); throw e; }
}
/** 이름을 지운다. 링크 목록은 남아서 다른 이름으로 다시 열 수 있다 */
export async function closeLinkHost(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user, true), h = await db.query.linkHosts.findFirst({ where: eq(t.linkHosts.zoneId, z.id) }); if (!h) return;
  if (z.cfZoneId && h.recordId) await cf("DELETE", `/zones/${z.cfZoneId}/dns_records/${h.recordId}`).catch(() => undefined);
  await db.delete(t.linkHosts).where(eq(t.linkHosts.zoneId, z.id));
}
const ABC = "abcdefghjkmnpqrstuvwxyz23456789";
const randomSlug = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => ABC[x % ABC.length]).join("");
function cleanUrl(raw: string, own?: string): string {
  const s = raw.trim(); let u: URL; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`); } catch { throw new Error("보낼 주소를 확인해 주세요."); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname.includes(".")) throw new Error("https:// 로 시작하는 주소를 넣어 주세요.");
  if (own && u.hostname === own) throw new Error("짧은 주소로 다시 보낼 수는 없어요.");
  return u.toString();
}
export async function saveLink(zoneId: string, user: U, l: { id?: string; slug?: string; url: string }) {
  const z = await member(zoneId, user), host = await db.query.linkHosts.findFirst({ where: eq(t.linkHosts.zoneId, z.id) }), url = cleanUrl(l.url, host?.hostname);
  const slug = (l.slug ?? "").trim().replace(/^\/+/, "").toLowerCase() || randomSlug();
  if (!/^[a-z0-9가-힣][a-z0-9가-힣_-]{0,59}$/.test(slug)) throw new Error("짧은 이름은 한글, 영문, 숫자, -, _ 로 60자까지 쓸 수 있어요.");
  const same = await db.query.domainLinks.findFirst({ where: and(eq(t.domainLinks.zoneId, z.id), eq(t.domainLinks.slug, slug)) });
  if (same && same.id !== l.id) throw new Error(`'${slug}' 은(는) 이미 쓰고 있는 이름이에요.`);
  if (l.id) { await db.update(t.domainLinks).set({ slug, url }).where(and(eq(t.domainLinks.id, l.id), eq(t.domainLinks.zoneId, z.id))); return { slug }; }
  if ((await db.$count(t.domainLinks, eq(t.domainLinks.zoneId, z.id))) >= MAX_LINKS) throw new Error(`도메인마다 ${MAX_LINKS}개까지 만들 수 있어요.`);
  await db.insert(t.domainLinks).values({ zoneId: z.id, slug, url }); return { slug };
}
export async function deleteLink(zoneId: string, user: U, id: string) { const z = await member(zoneId, user); await db.delete(t.domainLinks).where(and(eq(t.domainLinks.id, id), eq(t.domainLinks.zoneId, z.id))); }

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|kakaotalk-scrap|whatsapp|curl|wget|monitor/i;
/** 이 이름이 짧은 주소용인지 */
export async function linkHost(host: string) {
  if (ownDomains().some((b) => host === b || host.endsWith(`.${b}`))) return null;
  const [r] = await db.select({ zoneId: t.linkHosts.zoneId, zone: t.dnsZones.name, banned: t.users.banned, gone: t.users.deletedAt }).from(t.linkHosts).innerJoin(t.dnsZones, eq(t.dnsZones.id, t.linkHosts.zoneId)).innerJoin(t.users, eq(t.users.id, t.dnsZones.ownerId)).where(eq(t.linkHosts.hostname, host));
  return r && !r.banned && !r.gone ? r : null;
}
/** 짧은 주소 열기. 첫 화면은 도메인으로 보내고, 없는 이름이면 null. 로봇과 미리보기는 클릭으로 세지 않는다 */
export async function followLink(h: { zoneId: string; zone: string }, pathname: string, visit: { count: boolean; agent: string }): Promise<string | null> {
  let slug: string; try { slug = decodeURIComponent(pathname).replace(/^\/+|\/+$/g, "").normalize("NFC").toLowerCase(); } catch { return null; }
  if (!slug) return `https://${h.zone}/`;
  const l = await db.query.domainLinks.findFirst({ where: and(eq(t.domainLinks.zoneId, h.zoneId), eq(t.domainLinks.slug, slug)) }); if (!l) return null;
  if (visit.count && !BOT.test(visit.agent)) {
    await db.update(t.domainLinks).set({ clicks: sql`${t.domainLinks.clicks} + 1`, lastAt: new Date() }).where(eq(t.domainLinks.id, l.id));
    await db.insert(t.linkDays).values({ linkId: l.id, day: today(), clicks: 1 }).onConflictDoUpdate({ target: [t.linkDays.linkId, t.linkDays.day], set: { clicks: sql`${t.linkDays.clicks} + 1` } });
  }
  return l.url;
}

// ───── 문의 폼 ─────
export const MAX_FORMS = 10, KEEP_ENTRIES = 1000;
export async function formsOf(zoneId: string, user: U) {
  const z = await member(zoneId, user), forms = await db.select().from(t.domainForms).where(eq(t.domainForms.zoneId, z.id)).orderBy(desc(t.domainForms.createdAt));
  const n = forms.length ? await db.select({ formId: t.formEntries.formId, all: sql<number>`count(*)::int`, fresh: sql<number>`(count(*) filter (where not ${t.formEntries.read}))::int` }).from(t.formEntries).where(inArray(t.formEntries.formId, forms.map((f) => f.id))).groupBy(t.formEntries.formId) : [];
  return forms.map((f) => ({ id: f.id, name: f.name, notify: f.notify, action: domainUrl(`/api/f/${f.id}`), total: n.find((x) => x.formId === f.id)?.all ?? 0, fresh: n.find((x) => x.formId === f.id)?.fresh ?? 0 }));
}
export async function createForm(zoneId: string, user: U, name: string) {
  const z = await member(zoneId, user); if ((await db.$count(t.domainForms, eq(t.domainForms.zoneId, z.id))) >= MAX_FORMS) throw new Error(`도메인마다 ${MAX_FORMS}개까지 만들 수 있어요.`);
  const [f] = await db.insert(t.domainForms).values({ zoneId: z.id, name: name.trim() || "문의" }).returning(); return { id: f!.id };
}
async function myForm(zoneId: string, user: U, id: string) { const z = await member(zoneId, user), f = await db.query.domainForms.findFirst({ where: and(eq(t.domainForms.id, id), eq(t.domainForms.zoneId, z.id)) }); if (!f) throw new Error("폼을 찾을 수 없어요."); return f; }
export async function updateForm(zoneId: string, user: U, id: string, p: { notify: boolean }) { const f = await myForm(zoneId, user, id); await db.update(t.domainForms).set({ notify: p.notify }).where(eq(t.domainForms.id, f.id)); }
export async function deleteForm(zoneId: string, user: U, id: string) { const f = await myForm(zoneId, user, id); await db.delete(t.domainForms).where(eq(t.domainForms.id, f.id)); }
/** 받은 문의. 열어 보면 읽은 것이 된다 */
export async function entriesOf(zoneId: string, user: U, id: string) {
  const f = await myForm(zoneId, user, id), rows = await db.select().from(t.formEntries).where(eq(t.formEntries.formId, f.id)).orderBy(desc(t.formEntries.createdAt)).limit(200);
  const fresh = rows.filter((r) => !r.read).map((r) => r.id); if (fresh.length) await db.update(t.formEntries).set({ read: true }).where(inArray(t.formEntries.id, fresh));
  return rows.map((r) => ({ id: r.id, data: r.data, fresh: !r.read, createdAt: r.createdAt }));
}
export async function deleteEntry(zoneId: string, user: U, id: string, entry: string) { const f = await myForm(zoneId, user, id); await db.delete(t.formEntries).where(and(eq(t.formEntries.id, entry), eq(t.formEntries.formId, f.id))); }

/** 이 도메인의 페이지에서 보냈는지. 다른 사이트가 남의 폼으로 보내지 못하게 한다 */
export function fromZone(origin: string | null, zone: string): boolean { try { const h = new URL(origin ?? "").hostname.toLowerCase(); return h === zone || h.endsWith(`.${zone}`); } catch { return false; } }
export async function formTarget(id: string) {
  const [r] = await db.select({ form: t.domainForms, zone: t.dnsZones.name, zoneId: t.dnsZones.id, email: t.users.email, banned: t.users.banned, gone: t.users.deletedAt }).from(t.domainForms).innerJoin(t.dnsZones, eq(t.dnsZones.id, t.domainForms.zoneId)).innerJoin(t.users, eq(t.users.id, t.dnsZones.ownerId)).where(eq(t.domainForms.id, id));
  return r && !r.banned && !r.gone ? r : null;
}
/** 문의 하나 받기. _ 로 시작하는 이름은 설정이라 저장하지 않는다. 사람이 못 보는 칸(_gotcha)이 차 있으면 로봇으로 보고 버린다 */
export async function receive(f: NonNullable<Awaited<ReturnType<typeof formTarget>>>, raw: [string, string][], mail = sendMail): Promise<void> {
  if (raw.some(([k, v]) => k === "_gotcha" && v.trim())) return;
  const data: Record<string, string> = {};
  for (const [k, v] of raw.slice(0, 40)) { const key = k.trim().slice(0, 60); if (!key || key.startsWith("_") || key === "__proto__" || !v.trim()) continue; data[key] = (data[key] ? `${data[key]}, ${v}` : v).slice(0, 5000); }
  if (!Object.keys(data).length) throw new Error("보낼 내용을 적어 주세요.");
  await db.insert(t.formEntries).values({ formId: f.form.id, data });
  await db.execute(sql`delete from form_entries where form_id = ${f.form.id} and id not in (select id from form_entries where form_id = ${f.form.id} order by created_at desc limit ${KEEP_ENTRIES})`);
  if (!f.form.notify) return;
  // 문의가 쏟아져도 메일은 하루 50통까지만
  const n = await db.$count(t.formEntries, and(eq(t.formEntries.formId, f.form.id), gte(t.formEntries.createdAt, new Date(Date.now() - 86_400_000)))); if (n > 50) { if (!(await once(`form-flood:${f.form.id}:${today()}`))) return; }
  const reply = Object.entries(data).find(([k, v]) => /mail|메일/i.test(k) && /^[^@\s,<>]+@[^@\s,<>]+\.[^@\s,<>]+$/.test(v))?.[1];
  await mail(f.email, `새 문의: ${f.form.name.replace(/[\r\n]/g, " ")} (${f.zone})`, `${Object.entries(data).map(([k, v]) => `<p><b>${escapeHtml(k)}</b><br>${escapeHtml(v).replace(/\n/g, "<br>")}</p>`).join("")}${button(domainUrl(`/domains/${f.zoneId}?tab=forms`), "문의 보기")}`, { replyTo: reply }).catch((e) => console.error("[form mail]", e instanceof Error ? e.message : e));
}

// ───── 점검 화면 ─────
export async function noticeOf(zoneId: string) { const z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, zoneId) }); return z ? { name: z.name, notice: z.extras.maintenance ?? null } : null; }

// ───── 사이트 검사 ─────
export type Check = { group: "보안" | "속도" | "검색과 공유"; ok: boolean; title: string; detail?: string; fix: string; /** 고치러 갈 탭 */ tab?: string };
const attr = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag)?.slice(1).find((x) => x !== undefined)?.trim();
/** 첫 화면의 내용으로 할 수 있는 검사 (네트워크를 쓰지 않는다) */
export function pageChecks(html: string, h: Headers, ms: number): Check[] {
  const tags = html.slice(0, 600_000).match(/<(?:meta|link|html)\b[^>]*>/gi) ?? [], meta = (k: string) => { const g = tags.find((x) => /^<meta/i.test(x) && [attr(x, "name"), attr(x, "property")].some((v) => v?.toLowerCase() === k)); return g ? attr(g, "content") || undefined : undefined; };
  const title = /<title[^>]*>([^<]*)/i.exec(html)?.[1]?.trim(), size = Math.round(Buffer.byteLength(html) / 1024), hsts = h.get("strict-transport-security"), noindex = /noindex/i.test(`${meta("robots") ?? ""} ${h.get("x-robots-tag") ?? ""}`);
  return [
    { group: "보안", ok: h.get("x-content-type-options")?.toLowerCase() === "nosniff" && (!!h.get("x-frame-options") || /frame-ancestors/i.test(h.get("content-security-policy") ?? "")), title: "보안 헤더가 있어요", fix: "보안 헤더를 켜면 화면 끼워 넣기 같은 공격을 막아요.", tab: "redirects" },
    { group: "보안", ok: !!hsts && !/max-age=0\b/.test(hsts), title: "브라우저가 HTTPS를 기억해요", fix: "응답 헤더에 Strict-Transport-Security 를 넣어 주세요. 값은 max-age=15552000 이면 돼요.", tab: "redirects" },
    { group: "속도", ok: ms < 800, title: "첫 응답이 빨라요", detail: `${ms}ms`, fix: "서버가 느리게 답해요. 캐시 규칙을 넣거나 서버 사양을 확인해 주세요.", tab: "redirects" },
    { group: "속도", ok: /br|gzip|zstd|deflate/i.test(h.get("content-encoding") ?? ""), title: "압축해서 보내요", fix: "Brotli 압축을 켜 주세요.", tab: "speed" },
    { group: "속도", ok: size < 200, title: "첫 화면 문서가 가벼워요", detail: `${size}KB`, fix: "HTML 문서가 커요. 긴 스크립트와 그림을 파일로 나눠 주세요." },
    { group: "검색과 공유", ok: !!title, title: "제목이 있어요", detail: title?.slice(0, 60), fix: "<title>에 사이트 이름을 적어 주세요." },
    { group: "검색과 공유", ok: !!meta("description"), title: "설명이 있어요", detail: meta("description")?.slice(0, 80), fix: "<meta name=\"description\">에 한두 문장으로 소개를 적어 주세요." },
    { group: "검색과 공유", ok: !!meta("og:image"), title: "공유할 때 그림이 나와요", fix: "<meta property=\"og:image\">에 그림 주소를 넣으면 카카오톡 미리보기에 나와요." },
    { group: "검색과 공유", ok: !!meta("viewport"), title: "휴대폰 화면에 맞아요", fix: "<meta name=\"viewport\" content=\"width=device-width\">를 넣어 주세요." },
    { group: "검색과 공유", ok: !noindex, title: "검색 엔진이 볼 수 있어요", fix: "noindex 가 있어서 검색에 나오지 않아요. 일부러 넣은 게 아니면 지워 주세요." },
  ];
}
const certOf = (ip: string, host: string) => new Promise<{ ok: boolean; days: number | null }>((done) => {
  const s = tls.connect({ host: ip, port: 443, servername: host, rejectUnauthorized: false, timeout: 8000 }, () => { const c = s.getPeerCertificate(); done({ ok: s.authorized, days: c?.valid_to ? Math.floor((Date.parse(c.valid_to) - Date.now()) / 86_400_000) : null }); s.destroy(); });
  s.on("timeout", () => { s.destroy(); done({ ok: false, days: null }); }); s.on("error", () => done({ ok: false, days: null }));
});
const toHttps = (ip: string, host: string) => new Promise<boolean>((done) => {
  const r = http.request({ host: ip, port: 80, path: "/", method: "GET", headers: { host, "user-agent": "Audest-Check" }, timeout: 8000 }, (x) => { x.destroy(); done([301, 302, 307, 308].includes(x.statusCode ?? 0) && /^https:\/\//i.test(x.headers.location ?? "")); });
  r.on("timeout", () => r.destroy()); r.on("error", () => done(false)); r.end();
});
/** 본문은 1MB까지만 읽는다 */
async function bodyOf(r: Response): Promise<string> {
  const rd = r.body?.getReader(); if (!rd) return ""; const parts: Uint8Array[] = []; let n = 0;
  while (n < 1_000_000) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; }
  await rd.cancel().catch(() => undefined); return Buffer.concat(parts).toString("utf8");
}
export async function inspect(zoneId: string, user: U): Promise<{ url: string; status: number; score: number; checks: Check[] }> {
  const z = await zoneAccess(zoneId, user), ips = await assertPublicHost(z.name).catch(() => { throw new Error(`${z.name} 주소가 아직 어디에도 연결되지 않았어요. DNS에 A 레코드를 먼저 넣어 주세요.`); });
  const ip = ips.find((x) => !x.includes(":")) ?? ips[0]!, [cert, up] = await Promise.all([certOf(ip, z.name), toHttps(ip, z.name)]);
  const checks: Check[] = [
    { group: "보안", ok: cert.ok && (cert.days ?? 0) > 7, title: "보안 인증서가 올바르요", detail: cert.days === null ? undefined : `${cert.days}일 남음`, fix: "인증서를 믿을 수 없거나 곧 끝나요. 웹사이트 레코드의 프록시를 켜면 자동으로 발급돼요.", tab: "dns" },
    { group: "보안", ok: up, title: "http로 와도 https로 열려요", fix: "'항상 HTTPS로 보내기'를 켜 주세요.", tab: "speed" },
  ];
  let url = new URL(`https://${z.name}/`), res: Response | null = null, ms = 0;
  for (let i = 0; i < 5; i++) {
    await assertPublicUrl(url.toString()); const at = Date.now();
    res = await fetch(url, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; Audest-Check)", accept: "text/html", "accept-encoding": "br, gzip" }, signal: AbortSignal.timeout(12_000) }).catch(() => null); ms = Date.now() - at;
    const to = res && res.status >= 300 && res.status < 400 ? res.headers.get("location") : null; if (!to) break;
    await res!.body?.cancel().catch(() => undefined); url = new URL(to, url);
  }
  if (!res || res.status >= 400 || (res.status >= 300 && res.status < 400)) { await res?.body?.cancel().catch(() => undefined); throw new Error(`사이트가 열리지 않아요 (${res ? `응답 ${res.status}` : "연결 실패"}). 서버가 켜져 있는지 확인한 뒤 다시 검사해 주세요.`); }
  checks.push(...pageChecks(await bodyOf(res), res.headers, ms));
  return { url: url.toString(), status: res.status, score: Math.round((checks.filter((c) => c.ok).length / checks.length) * 100), checks };
}
