// 도메인의 기본 관리: 네임서버 바꾸기 · 이전 잠금 · 기간 연장 · 옮겨 가기 · DNS 옮기기 · 서버 연결 · 보호 점검.
// 등록 업체 작업은 OpenProvider API 로 하고, API 가 없거나 실패하면 관리자에게 요청이 간다 (손님에게는 "요청을 받았어요").
import { Resolver } from "node:dns/promises";
import { db, t, eq, and, gt, lt, isNotNull } from "@aude/db";
import type { ZoneExtras } from "@aude/db/schema";
import { cf } from "./cloudflare";
import { env, domainUrl } from "./env";
import { wsAccess, audit } from "./workspaces";
import { zoneAccess, zoneForOwner, saveExtras, createRecord, deleteRecord, type ZoneRow, type DnsRec, type RecInput } from "./zones";
import { openproviderReady, opFind, opUpdate, opRenew, opAuthCode, opInfo } from "./openprovider";
import { getServerAccess, can } from "./permissions";
import { addCustomDomain, removeDomain } from "./domains";
import { renewalPrice } from "./registrar";
import { notify } from "./discord";
import { notices, once } from "./notices";
import { systemLog } from "./activity";
import { HOST_RE } from "./hostnames";

type U = { id: string; role?: string };
const DAY = 86_400_000;
const pub = new Resolver({ timeout: 3000, tries: 1 }); pub.setServers(["1.1.1.1", "8.8.8.8"]);

/** 산 도메인만. 등록 업체의 번호를 찾아 둔다 */
async function registered(z: ZoneRow): Promise<number | null> {
  if (!z.purchased) throw new Error("다른 곳에서 산 도메인은 산 곳에서 바꿔 주세요.");
  if (z.status === "REGISTERING") throw new Error("아직 등록하는 중이에요. 등록이 끝나면 바꿀 수 있어요.");
  if (z.extras.registrarId) return z.extras.registrarId;
  if (!openproviderReady()) return null;
  const id = await opFind(z.name).catch(() => null);
  if (id) await saveExtras(z, { registrarId: id });
  return id;
}
/** 등록 업체에 바로 하고, 안 되면 관리자에게. true = 바로 끝남 */
async function atRegistrar(z: ZoneRow, what: string, run: (id: number) => Promise<unknown>): Promise<boolean> {
  const id = await registered(z);
  if (id) try { await run(id); return true; } catch (e) { await systemLog("warn", "domains", `${z.name}: ${what} 실패`, { error: e instanceof Error ? e.message : String(e) }).catch(() => undefined); }
  await notify("payment", "도메인 작업 요청", `${z.name}\n${what}\n등록 업체 화면에서 직접 처리해 주세요.`).catch(() => undefined);
  return false;
}
const note = (z: ZoneRow, user: U, action: string, meta: Record<string, unknown> = {}) => (z.workspaceId ? audit(z.workspaceId, user.id, action, { target: z.id, meta: { name: z.name, ...meta } }) : Promise.resolve());

// ───── 네임서버 ─────
/** 지금 세상에 알려진 네임서버 (공개 DNS 로 조회) */
export async function liveNameServers(name: string): Promise<string[]> {
  return (await pub.resolveNs(name).catch(() => [] as string[])).map((x) => x.toLowerCase().replace(/\.$/, "")).sort();
}
/** 산 도메인의 네임서버를 바꾼다. null 이면 Audest 네임서버로 되돌린다 */
export async function setNameServers(zoneId: string, user: U, list: string[] | null): Promise<{ done: boolean }> {
  const z = await zoneForOwner(zoneId, user, true);
  if (z.extras.dnssec === "on") throw new Error("DNSSEC 를 켠 채로 네임서버를 바꾸면 사이트가 안 열려요. 보안 탭에서 DNSSEC 를 끄고 이틀 뒤에 바꿔 주세요.");
  const custom = list?.map((x) => x.trim().toLowerCase().replace(/\.$/, "")).filter(Boolean) ?? null;
  const ns = custom ?? z.nameServers;
  if (custom) {
    if (new Set(custom).size !== custom.length || custom.length < 2 || custom.length > 6) throw new Error("네임서버를 서로 다르게 2개에서 6개까지 적어 주세요.");
    const bad = custom.find((x) => !HOST_RE.test(x)); if (bad) throw new Error(`네임서버 주소를 확인해 주세요: ${bad}`);
    if (custom.some((x) => x === z.name || x.endsWith(`.${z.name}`))) throw new Error("이 도메인 안의 이름(예: ns1." + z.name + ")은 네임서버로 쓸 수 없어요. 고객지원에 알려 주세요.");
    for (const x of custom) if (!(await pub.resolve4(x).catch(() => [])).length && !(await pub.resolve6(x).catch(() => [])).length) throw new Error(`${x} 주소를 찾을 수 없어요. 오타가 없는지 확인해 주세요.`);
  } else if (!ns.length) throw new Error("Audest 네임서버가 아직 준비되지 않았어요.");
  const done = await atRegistrar(z, `네임서버를 ${ns.join(", ")} (으)로 바꾸기`, (id) => opUpdate(id, { name_servers: ns.map((name, i) => ({ name, seq_nr: i + 1 })) }));
  await saveExtras(z, { customNs: custom ?? undefined });
  await note(z, user, "zone.nameservers", { to: ns });
  return { done };
}

// ───── 보호 ─────
/** 관리 잠금: 켜 두면 DNS · 네임서버 · 메일 같은 설정을 아무도 바꿀 수 없다 */
export async function setProtect(zoneId: string, user: U, on: boolean) {
  const z = await zoneForOwner(zoneId, user);
  await saveExtras(z, { protect: on || undefined });
  await note(z, user, on ? "zone.locked" : "zone.unlocked");
}
/** 이전 잠금: 다른 업체로 몰래 옮겨 가지 못하게 */
export async function setTransferLock(zoneId: string, user: U, on: boolean): Promise<{ done: boolean }> {
  const z = await zoneForOwner(zoneId, user, true);
  const done = await atRegistrar(z, on ? "이전 잠금 켜기" : "이전 잠금 끄기", (id) => opUpdate(id, { is_locked: on }));
  await saveExtras(z, { transferLock: on }); await note(z, user, "zone.transfer_lock", { on });
  return { done };
}
/** 등록자 정보 숨기기 (WHOIS) */
export async function setWhoisPrivacy(zoneId: string, user: U, on: boolean): Promise<{ done: boolean }> {
  const z = await zoneForOwner(zoneId, user, true);
  const done = await atRegistrar(z, on ? "등록자 정보 숨기기" : "등록자 정보 보이기", (id) => opUpdate(id, { is_private_whois_enabled: on }));
  await saveExtras(z, { whoisPrivacy: on }); return { done };
}
/** 다른 업체로 옮길 때 쓰는 인증 코드. 이전 잠금을 먼저 풀어야 한다 */
export async function transferCode(zoneId: string, user: U): Promise<{ code: string | null }> {
  const z = await zoneForOwner(zoneId, user, true);
  if (z.extras.transferLock !== false) throw new Error("이전 잠금을 먼저 꺼 주세요.");
  const id = await registered(z);
  const code = id ? await opAuthCode(id).catch(() => null) : null;
  if (!code) await notify("payment", "도메인 작업 요청", `${z.name}\n인증 코드(Auth Code)를 발급해서 손님에게 보내 주세요.`).catch(() => undefined);
  await note(z, user, "zone.transfer_code");
  const owner = await db.query.users.findFirst({ where: eq(t.users.id, z.ownerId) });
  if (owner) void notices.domainTransferCode(owner, { name: z.name, zoneId: z.id });
  return { code };
}

/** 지금 상태와 보호 점검 */
export async function careOf(zoneId: string, user: U) {
  let z = await zoneAccess(zoneId, user);
  const id = z.purchased && z.status !== "REGISTERING" ? await registered(z).catch(() => null) : null;
  // 등록 업체의 실제 값으로 맞춘다 (관리자가 손으로 바꿨을 수도 있다)
  const info = id ? await opInfo(id).catch(() => null) : null;
  if (info) {
    const ours = [...z.nameServers].sort().join(), theirs = [...info.nameServers].sort().join();
    z = await saveExtras(z, { registrarId: id!, transferLock: info.locked, whoisPrivacy: info.whoisPrivacy, customNs: theirs && theirs !== ours ? info.nameServers : undefined });
    if (info.expiresAt && Math.abs(info.expiresAt.getTime() - (z.expiresAt?.getTime() ?? 0)) > DAY) await db.update(t.dnsZones).set({ expiresAt: (z = { ...z, expiresAt: info.expiresAt }).expiresAt }).where(eq(t.dnsZones.id, z.id));
  }
  const live = await liveNameServers(z.name), e = z.extras;
  const pointed = live.length > 0 && z.nameServers.every((x) => live.includes(x.toLowerCase()));
  const recs = z.cfZoneId ? await cf<DnsRec[]>("GET", `/zones/${z.cfZoneId}/dns_records?per_page=500`).catch(() => [] as DnsRec[]) : [];
  const set = z.cfZoneId ? await cf<{ id: string; value: unknown }[]>("GET", `/zones/${z.cfZoneId}/settings`).catch(() => []) : [];
  const txt = (p: string, at = z.name) => recs.some((r) => r.type === "TXT" && r.name === at && r.content.replace(/"/g, "").toLowerCase().startsWith(p));
  const days = z.expiresAt ? Math.ceil((z.expiresAt.getTime() - Date.now()) / DAY) : null;
  const checks: { id: string; ok: boolean; title: string; fix: string }[] = [
    { id: "ns", ok: pointed || !!e.customNs, title: "네임서버가 연결돼 있어요", fix: "네임서버를 Audest 주소로 바꿔 주세요." },
    { id: "protect", ok: !!e.protect, title: "관리 잠금이 켜져 있어요", fix: "관리 잠금을 켜면 실수나 해킹으로 설정이 바뀌는 일을 막아요." },
    ...(z.purchased ? [
      { id: "lock", ok: e.transferLock !== false, title: "이전 잠금이 켜져 있어요", fix: "옮길 계획이 없으면 이전 잠금을 켜 주세요." },
      { id: "renew", ok: z.autoRenew || (days ?? 999) > 60, title: "기간이 넉넉하거나 자동 연장이 켜져 있어요", fix: "만료되면 다른 사람이 살 수 있어요. 연장하거나 자동 연장을 켜 주세요." },
    ] : []),
    { id: "dnssec", ok: e.dnssec === "on", title: "DNSSEC 가 켜져 있어요", fix: "보안 탭에서 DNSSEC 를 켜면 가짜 주소로 빼돌리는 공격을 막아요." },
    { id: "https", ok: set.some((s) => s.id === "always_use_https" && s.value === "on"), title: "늘 HTTPS 로 열려요", fix: "속도 · SSL 탭에서 '항상 HTTPS 로 보내기'를 켜 주세요." },
    { id: "ip", ok: !recs.some((r) => ["A", "AAAA"].includes(r.type) && [z.name, `www.${z.name}`].includes(r.name) && !r.proxied), title: "웹사이트의 서버 IP 가 숨겨져 있어요", fix: "DNS 탭에서 @ 와 www 의 프록시를 켜 주세요. 게임 서버 주소라면 그대로 두세요." },
    { id: "spoof", ok: txt("v=spf1") && txt("v=dmarc1", `_dmarc.${z.name}`), title: "내 도메인을 사칭한 메일을 막아요", fix: "메일을 안 쓰더라도 사칭 메일 막기를 켜는 게 좋아요." },
  ];
  return {
    purchased: z.purchased, registering: z.status === "REGISTERING", expiresAt: z.expiresAt, days, autoRenew: z.autoRenew, pricePerYear: z.purchased ? await renewalPrice(z.name).catch(() => null) : null,
    protect: !!e.protect, transferLock: e.transferLock !== false, whoisPrivacy: !!e.whoisPrivacy, ours: z.nameServers, customNs: e.customNs ?? null, live, pointed, checks,
  };
}
/** 메일을 안 쓰는 도메인: 이 이름으로 온 메일은 모두 가짜라고 알린다. 이미 메일 설정이 있으면 건드리지 않는다 */
export async function blockSpoofing(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user, true);
  const recs = await cf<DnsRec[]>("GET", `/zones/${z.cfZoneId}/dns_records?per_page=500`);
  if (recs.some((r) => r.type === "MX") || recs.some((r) => r.type === "TXT" && r.name === z.name && /v=spf1/i.test(r.content))) throw new Error("이 도메인은 메일을 쓰고 있어요. 메일 탭의 '메일 보내기 켜기'를 쓰면 필요한 설정이 들어가요.");
  await createRecord(zoneId, user, { type: "TXT", name: "@", content: "v=spf1 -all" });
  if (!recs.some((r) => r.name === `_dmarc.${z.name}`)) await createRecord(zoneId, user, { type: "TXT", name: "_dmarc", content: "v=DMARC1; p=reject;" });
}

// ───── DNSSEC (산 도메인은 등록 업체까지 자동으로) ─────
type Dnssec = { status: string; ds?: string; flags?: number; algorithm?: string; public_key?: string };
export async function setDnssec(zoneId: string, user: U, on: boolean): Promise<{ status: string; ds?: string; done: boolean }> {
  const z = await zoneAccess(zoneId, user, true);
  if (!z.cfZoneId) throw new Error("이 도메인은 아직 준비 중이에요.");
  if (z.extras.customNs) throw new Error("다른 네임서버를 쓰는 동안에는 켤 수 없어요.");
  let done = true, r: Dnssec = { status: on ? "pending" : "disabled" };
  if (on) {
    r = await cf<Dnssec>("PATCH", `/zones/${z.cfZoneId}/dnssec`, { status: "active" });
    if (z.purchased && r.public_key) done = await atRegistrar(z, `DNSSEC 켜기\nDS: ${r.ds ?? ""}`, (id) => opUpdate(id, { is_dnssec_enabled: true, dnssec_keys: [{ flags: r.flags ?? 257, alg: Number(r.algorithm ?? 13), protocol: 3, pub_key: r.public_key }] }));
    await saveExtras(z, { dnssec: "on", dnssecOffAt: undefined });
  } else {
    // DS 를 먼저 지우고, 세상에 남은 기록이 사라질 때까지(이틀) 서명은 계속한다. 바로 끄면 사이트가 안 열린다
    if (z.purchased) done = await atRegistrar(z, "DNSSEC 끄기 (DS 지우기)", (id) => opUpdate(id, { is_dnssec_enabled: false, dnssec_keys: [] }));
    await saveExtras(z, { dnssec: undefined, dnssecOffAt: new Date().toISOString() });
  }
  await note(z, user, "zone.dnssec", { on });
  return { status: r.status, ds: r.ds, done };
}

// ───── DNS 한꺼번에 ─────
/** 지금 쓰는 레코드를 파일로 (BIND 형식) */
export async function exportDns(zoneId: string, user: U): Promise<{ name: string; text: string }> {
  const z = await zoneAccess(zoneId, user);
  const r = await fetch(`https://api.cloudflare.com/client/v4/zones/${z.cfZoneId}/dns_records/export`, { headers: { Authorization: `Bearer ${env("CF_API_TOKEN")}` }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error("DNS 파일을 만들지 못했어요.");
  // 파일 머리말에는 쓰는 업체 이름이 적혀 있어서 레코드만 남긴다
  return { name: z.name, text: (await r.text()).split("\n").filter((l) => !l.trim().startsWith(";") ).map((l) => l.replace(/\s*;\s*cf_tags=.*$/, "")).join("\n").trim() + "\n" };
}
/** 예전 DNS 에서 내보낸 파일 넣기. 같은 레코드가 이미 있으면 건너뛴다 */
export async function importDns(zoneId: string, user: U, text: string): Promise<{ added: number; total: number }> {
  const z = await zoneAccess(zoneId, user, true);
  if (text.length > 200_000) throw new Error("파일이 너무 커요.");
  await (await import("./domainTools")).snapshot(z).catch(() => undefined);
  const f = new FormData(); f.set("file", new Blob([text], { type: "text/plain" }), "zone.txt"); f.set("proxied", "false");
  const r = await fetch(`https://api.cloudflare.com/client/v4/zones/${z.cfZoneId}/dns_records/import`, { method: "POST", headers: { Authorization: `Bearer ${env("CF_API_TOKEN")}` }, body: f, signal: AbortSignal.timeout(30_000) });
  const j = (await r.json().catch(() => null)) as { success?: boolean; result?: { recs_added?: number; total_records_parsed?: number }; errors?: { message: string }[] } | null;
  if (!j?.success) throw new Error(`파일을 읽지 못했어요. ${j?.errors?.[0]?.message ?? "BIND 형식인지 확인해 주세요."}`);
  await note(z, user, "zone.dns_import", { added: j.result?.recs_added });
  return { added: j.result?.recs_added ?? 0, total: j.result?.total_records_parsed ?? 0 };
}
/** 지금 공개돼 있는 레코드를 찾아 넣는다 (네임서버를 바꿔도 사이트와 메일이 끊기지 않게). 흔한 이름만 찾을 수 있다 */
const COMMON = ["", "www", "mail", "m", "blog", "shop", "api", "app", "dev", "admin", "ftp", "smtp", "imap", "pop", "webmail", "autodiscover", "play", "mc", "cdn", "static", "img", "_dmarc", "default._domainkey", "google._domainkey", "selector1._domainkey", "selector2._domainkey"];
export async function scanDns(zoneId: string, user: U): Promise<{ added: number; found: number }> {
  const z = await zoneAccess(zoneId, user, true);
  if (!z.cfZoneId) throw new Error("이 도메인은 아직 준비 중이에요.");
  if ((await liveNameServers(z.name)).some((x) => z.nameServers.includes(x))) throw new Error("이미 Audest 네임서버를 쓰고 있어서 가져올 예전 레코드가 없어요.");
  const found: RecInput[] = [], host = (s: string) => (s ? `${s}.${z.name}` : z.name);
  // 와일드카드(*)가 있으면 없는 이름도 모두 답이 와서 구별한다
  const wild = (await pub.resolve4(`audest-check-${Date.now()}.${z.name}`).catch(() => [])).sort().join();
  if (wild) found.push(...wild.split(",").map((content) => ({ type: "A" as const, name: "*", content })));
  await Promise.all(COMMON.map(async (s) => {
    const h = host(s), name = s || "@";
    const cname = s ? await pub.resolveCname(h).catch(() => [] as string[]) : [];
    if (cname.length) { found.push({ type: "CNAME", name, content: cname[0]! }); return; }
    const [a, a6, txt, mx] = await Promise.all([pub.resolve4(h).catch(() => []), pub.resolve6(h).catch(() => []), pub.resolveTxt(h).catch(() => [] as string[][]), s ? [] : pub.resolveMx(h).catch(() => [])]);
    if (!s || [...a].sort().join() !== wild) found.push(...a.map((content) => ({ type: "A" as const, name, content })));
    found.push(...a6.map((content) => ({ type: "AAAA" as const, name, content })), ...txt.map((x) => ({ type: "TXT" as const, name, content: x.join("") })), ...mx.filter((x) => x.exchange).map((x) => ({ type: "MX" as const, name, content: x.exchange, priority: x.priority })));
  }));
  const have = await cf<DnsRec[]>("GET", `/zones/${z.cfZoneId}/dns_records?per_page=500`);
  const key = (type: string, n: string, c: string) => `${type}|${n === "@" ? z.name : n.endsWith(z.name) ? n : `${n}.${z.name}`}|${c.replace(/^"|"$/g, "").replace(/\.$/, "").toLowerCase()}`;
  const seen = new Set(have.map((r) => key(r.type, r.name, r.content)));
  let added = 0;
  for (const r of found) { if (seen.has(key(r.type, r.name, r.content))) continue; try { await createRecord(zoneId, user, { ...r, proxied: false }); added++; } catch { /* 이미 있거나 넣을 수 없는 레코드 */ } }
  return { added, found: found.length };
}

/** 내 서버를 이 도메인에 연결: 필요한 레코드를 대신 넣는다 */
export async function connectServer(zoneId: string, user: U & { role: "USER" | "ADMIN" }, serverId: string, sub: string) {
  const z = await zoneAccess(zoneId, user, true);
  const a = await getServerAccess(serverId, user);
  if (!a || !can(a.role, "network")) throw new Error("이 서버의 주소를 바꿀 권한이 없어요.");
  const s = sub.trim().toLowerCase().replace(/\.$/, ""), host = !s || s === "@" ? z.name : `${s}.${z.name}`;
  if (!HOST_RE.test(host)) throw new Error("이름을 확인해 주세요. (예: play)");
  const have = await cf<DnsRec[]>("GET", `/zones/${z.cfZoneId}/dns_records?name=${encodeURIComponent(host)}&per_page=100`);
  if (have.some((r) => ["A", "AAAA", "CNAME"].includes(r.type))) throw new Error(`${host} 에는 이미 연결된 레코드가 있어요. DNS 목록에서 먼저 지워 주세요.`);
  const { domain, records } = await addCustomDomain(a.server, host, user.id);
  const made: string[] = [];
  try {
    for (const r of records) made.push((await createRecord(zoneId, user, { type: r.type as RecInput["type"], name: r.name, content: r.type === "SRV" ? `0 5 ${r.port} ${r.target}` : r.value, proxied: false })).id);
  } catch (e) {
    for (const id of made) await deleteRecord(zoneId, user, id).catch(() => undefined);
    await removeDomain(domain.id, user.id).catch(() => undefined);
    throw e;
  }
  return { host, records: made.length };
}

// ───── 기간 연장 ─────
/** 연장 주문의 가격. 소유자나 워크스페이스 결제 담당만 */
export async function quoteRenewal(zoneId: string, userId: string, years: number): Promise<number> {
  const z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, zoneId) });
  if (!z?.purchased || z.status === "REGISTERING") throw new Error("연장할 수 있는 도메인이 아니에요.");
  if (z.ownerId !== userId) { if (!z.workspaceId) throw new Error("도메인을 찾을 수 없어요."); await wsAccess(z.workspaceId, { id: userId }, "BILLING"); }
  if ((z.expiresAt?.getTime() ?? Date.now()) + years * 365 * DAY > Date.now() + 10 * 365 * DAY) throw new Error("도메인은 앞으로 10년까지만 가질 수 있어요.");
  return (await renewalPrice(z.name)) * Math.max(1, Math.min(10, Math.round(years)));
}
export async function fulfillRenewal(order: { id: string; payload: { renewZoneId?: string; years?: number } }) {
  const z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, order.payload.renewZoneId!) });
  if (!z) throw new Error("도메인을 찾을 수 없어요.");
  if (!(await once(`domain-renew:${order.id}`))) return; // 같은 주문으로 두 번 연장하지 않는다
  const years = order.payload.years ?? 1;
  const done = await atRegistrar(z, `${years}년 연장 (주문 ${order.id}, 결제 끝남)`, (id) => opRenew(id, years));
  const until = new Date(z.expiresAt ?? Date.now()); until.setFullYear(until.getFullYear() + years);
  await db.update(t.dnsZones).set({ expiresAt: until }).where(eq(t.dnsZones.id, z.id));
  const owner = await db.query.users.findFirst({ where: eq(t.users.id, z.ownerId) });
  if (owner) void notices.domainRenewed(owner, { name: z.name, zoneId: z.id, until, pending: !done });
}
export async function setDomainAutoRenew(zoneId: string, user: U, on: boolean) {
  const z = await zoneForOwner(zoneId, user);
  if (!z.purchased) throw new Error("다른 곳에서 산 도메인은 산 곳에서 연장해 주세요.");
  await db.update(t.dnsZones).set({ autoRenew: on }).where(eq(t.dnsZones.id, zoneId));
}
/** 워커: 만료 알림 · 포인트로 자동 연장 · DNSSEC 마무리 */
export async function runDomainCare(now = new Date()) {
  const rows = await db.select().from(t.dnsZones).where(and(eq(t.dnsZones.purchased, true), isNotNull(t.dnsZones.expiresAt), lt(t.dnsZones.expiresAt, new Date(now.getTime() + 31 * DAY)), gt(t.dnsZones.expiresAt, now)));
  for (const z of rows) try {
    const owner = await db.query.users.findFirst({ where: eq(t.users.id, z.ownerId) });
    if (!owner || owner.deletedAt || z.status === "REGISTERING") continue;
    const days = Math.ceil((z.expiresAt!.getTime() - now.getTime()) / DAY), price = await renewalPrice(z.name), stamp = z.expiresAt!.toISOString().slice(0, 10);
    if (z.autoRenew && days <= 15 && owner.points >= price && !owner.banned) {
      const key = `domain-autorenew:${z.id}:${stamp}`;
      if (await once(key)) {
        const { createOrder } = await import("./billing");
        try { await createOrder({ userId: owner.id, type: "DOMAIN", method: "POINTS", payload: { renewZoneId: z.id, domain: z.name, years: 1 } }); }
        catch (e) { await db.delete(t.discordRewardKeys).where(eq(t.discordRewardKeys.key, key)); throw e; }
      }
      continue;
    }
    const at = [1, 3, 7, 14, 30].find((d) => days <= d);
    if (at && (await once(`domain-expiry:${z.id}:${stamp}:${at}`))) await notices.domainExpiring(owner, { name: z.name, zoneId: z.id, days, price, short: z.autoRenew ? Math.max(0, price - owner.points) : 0 });
  } catch (e) { await systemLog("error", "domains", `${z.name}: ${e instanceof Error ? e.message : String(e)}`).catch(() => undefined); }
  // DS 를 지운 지 이틀이 지난 도메인은 서명도 끈다
  for (const z of await db.select().from(t.dnsZones)) {
    if (!z.extras.dnssecOffAt || !z.cfZoneId || now.getTime() - Date.parse(z.extras.dnssecOffAt) < 2 * DAY) continue;
    await cf("PATCH", `/zones/${z.cfZoneId}/dnssec`, { status: "disabled" }).then(() => saveExtras(z, { dnssecOffAt: undefined } as Partial<ZoneExtras>)).catch(() => undefined);
  }
}
export const domainLink = (id: string) => domainUrl(`/domains/${id}`);
