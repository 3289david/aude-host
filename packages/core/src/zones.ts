// 손님 도메인 관리. DNS 는 Cloudflare 를 쓴다: 손님 도메인마다 우리 Cloudflare 계정에 존을 만들고,
// 손님은 도메인의 네임서버를 Cloudflare 것으로 바꾼다. 그 뒤 DNS · 보안 · 캐시 · 리디렉션 · 메일 전달을 이 화면에서 한다.
// 필요한 환경변수: CF_API_TOKEN (Zone 편집 · DNS 편집 · Zone 설정 · 방화벽 서비스 · 캐시 비우기 · Email Routing · Analytics 읽기), CF_ACCOUNT_ID
import { db, t, eq, and, or, inArray } from "@aude/db";
import type { ZoneExtras } from "@aude/db/schema";
import { cf } from "./cloudflare";
import { env, domainUrl } from "./env";
import { wsAccess, workspaceTarget, audit } from "./workspaces";
import { HOST_RE } from "./hostnames";
import { assertPublicUrl } from "./netGuard";

export type ZoneRow = typeof t.dnsZones.$inferSelect;
type U = { id: string; role?: string };

// ───── 권한 ─────
/** 이 도메인을 볼 수 있는지 · 바꿀 수 있는지. 워크스페이스 도메인은 워크스페이스 역할대로 */
export async function zoneAccess(zoneId: string, user: U, write = false, unverified = false): Promise<ZoneRow> {
  const z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, zoneId) });
  if (!z) throw new Error("도메인을 찾을 수 없어요.");
  const mine = z.ownerId === user.id || user.role === "ADMIN";
  if (!mine && !z.workspaceId) throw new Error("도메인을 찾을 수 없어요.");
  if (!mine) await wsAccess(z.workspaceId!, user, write ? "MEMBER" : "VIEWER");
  // 확인되지 않은 도메인은 지우는 것만 된다. 네임서버가 이미 우리 쪽을 가리키면 설정이 바로 세상에 나가기 때문
  if (write && !unverified && !z.purchased && !z.verifiedAt) throw new Error("먼저 도메인의 주인인지 확인해 주세요. 내 도메인에서 다시 연결하면 돼요.");
  if (write && z.extras.protect) throw new Error("관리 잠금이 켜져 있어요. '등록 · 보호' 탭에서 잠금을 풀고 다시 해 주세요.");
  return z;
}
/** 소유자나 워크스페이스 관리자만 할 수 있는 일 (네임서버 · 잠금 · 옮기기). change 면 관리 잠금도 본다 */
export async function zoneForOwner(zoneId: string, user: U, change = false): Promise<ZoneRow> {
  const z = await zoneAccess(zoneId, user, change);
  if (z.ownerId !== user.id && user.role !== "ADMIN") await wsAccess(z.workspaceId!, user, "ADMIN");
  return z;
}

export async function listZones(user: U) {
  const ws = await db.select({ id: t.workspaceMembers.workspaceId }).from(t.workspaceMembers).where(eq(t.workspaceMembers.userId, user.id));
  const cond = ws.length ? or(eq(t.dnsZones.ownerId, user.id), inArray(t.dnsZones.workspaceId, ws.map((w) => w.id))) : eq(t.dnsZones.ownerId, user.id);
  return db.select().from(t.dnsZones).where(cond!);
}

export function cleanDomain(raw: string) {
  const d = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "").replace(/\.$/, "");
  if (!HOST_RE.test(d)) throw new Error("도메인을 확인해 주세요. (예: example.com)");
  const own = ["audest.kr", "aude.kr", ...(process.env.SUBDOMAIN_BASES ?? "").split(",").map((x) => x.trim()).filter(Boolean)];
  if (own.some((b) => d === b || d.endsWith(`.${b}`))) throw new Error("이 도메인은 넣을 수 없어요.");
  return d;
}

// ───── 존 (도메인) ─────
/** 주인이 확인된 도메인 만들기. 확인은 domainVerify.ts 가 하고, 다른 곳에서 바로 부르면 안 된다 */
export async function addZone(user: { id: string }, raw: string, workspaceId?: string | null) {
  const name = cleanDomain(raw);
  workspaceId = await workspaceTarget(workspaceId, user);
  if (await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, name) })) throw new Error("이미 Audest 에 들어 있는 도메인이에요.");
  const mine = await db.select({ id: t.dnsZones.id }).from(t.dnsZones).where(eq(t.dnsZones.ownerId, user.id));
  if (mine.length >= 50) throw new Error("도메인은 50개까지 넣을 수 있어요.");
  const z = await cf<{ id: string; name_servers: string[]; status: string }>("POST", "/zones", { name, account: { id: env("CF_ACCOUNT_ID") }, type: "full" })
    .catch((e: Error) => { throw new Error(/already exists/i.test(e.message) ? "이 도메인은 다른 DNS 서비스 계정에 이미 연결돼 있어요. 거기서 먼저 지우거나 고객지원에 알려 주세요." : e.message); });
  const [row] = await db.insert(t.dnsZones).values({ ownerId: user.id, workspaceId: workspaceId ?? null, name, cfZoneId: z.id, status: z.status === "active" ? "ACTIVE" : "PENDING", nameServers: z.name_servers, verifiedAt: new Date() }).returning();
  await applyDefaults(z.id).catch(() => undefined);
  if (workspaceId) await audit(workspaceId, user.id, "zone.added", { target: row!.id, meta: { name } });
  return row!;
}

/** 새 도메인의 기본 보안: HTTPS 항상 · TLS 1.2 이상 · 봇 막기 */
async function applyDefaults(cfZoneId: string) {
  for (const [k, v] of [["always_use_https", "on"], ["min_tls_version", "1.2"], ["automatic_https_rewrites", "on"], ["ssl", "full"], ["security_level", "medium"]] as const) {
    await cf("PATCH", `/zones/${cfZoneId}/settings/${k}`, { value: v }).catch(() => undefined);
  }
  await cf("PUT", `/zones/${cfZoneId}/bot_management`, { fight_mode: true }).catch(() => undefined);
}

/** 네임서버를 바꿨는지 Cloudflare 에 다시 확인 */
export async function checkZone(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user);
  if (!z.cfZoneId || (!z.purchased && !z.verifiedAt)) return z;
  await cf("PUT", `/zones/${z.cfZoneId}/activation_check`).catch(() => undefined);
  const r = await cf<{ status: string; name_servers: string[] }>("GET", `/zones/${z.cfZoneId}`);
  const status = r.status === "active" ? "ACTIVE" : z.status === "REGISTERING" ? "REGISTERING" : "PENDING";
  const [row] = await db.update(t.dnsZones).set({ status, nameServers: r.name_servers }).where(eq(t.dnsZones.id, zoneId)).returning();
  return row!;
}

export async function removeZone(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user, true, true);
  if (z.ownerId !== user.id && user.role !== "ADMIN") await wsAccess(z.workspaceId!, user, "ADMIN");
  if (z.purchased) throw new Error("Audest 에서 산 도메인은 지울 수 없어요. 다른 곳으로 옮기려면 '등록 · 보호' 탭을 써 주세요.");
  if (z.cfZoneId) await cf("DELETE", `/zones/${z.cfZoneId}`).catch(() => undefined);
  await db.delete(t.dnsZones).where(eq(t.dnsZones.id, zoneId));
}

export async function moveZone(zoneId: string, user: U, workspaceId: string | null) {
  const z = await zoneAccess(zoneId, user, true);
  if (z.ownerId !== user.id) throw new Error("도메인 소유자만 옮길 수 있어요.");
  workspaceId = await workspaceTarget(workspaceId, user);
  await db.update(t.dnsZones).set({ workspaceId }).where(eq(t.dnsZones.id, zoneId));
  if (workspaceId) await audit(workspaceId, user.id, "zone.added", { target: zoneId, meta: { name: z.name } });
}

// ───── DNS 레코드 ─────
export type DnsRec = { id: string; type: string; name: string; content: string; proxied: boolean; proxiable: boolean; ttl: number; priority?: number; comment?: string | null; data?: Record<string, unknown> };
const TYPES = ["A", "AAAA", "CNAME", "TXT", "MX", "SRV", "CAA", "NS"] as const;
export type RecInput = { type: (typeof TYPES)[number]; name: string; content: string; proxied?: boolean; ttl?: number; priority?: number; comment?: string; data?: Record<string, unknown> };

const cfz = (z: ZoneRow) => { if (!z.cfZoneId) throw new Error("이 도메인은 아직 준비 중이에요."); return z.cfZoneId; };

export async function listRecords(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user);
  return cf<DnsRec[]>("GET", `/zones/${cfz(z)}/dns_records?per_page=500`);
}

function recBody(z: ZoneRow, r: RecInput) {
  if (!TYPES.includes(r.type)) throw new Error("지원하지 않는 레코드 종류예요.");
  const name = r.name.trim() === "@" || !r.name.trim() ? z.name : r.name.trim().endsWith(z.name) ? r.name.trim() : `${r.name.trim()}.${z.name}`;
  const canProxy = ["A", "AAAA", "CNAME"].includes(r.type), content = r.content.trim();
  // SRV · CAA 는 값을 나눠서 보내야 한다: "0 5 25565 play.example.com" · '0 issue "letsencrypt.org"'
  if (r.type === "SRV") {
    const m = /^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)$/.exec(content);
    if (!m || +m[1]! > 65535 || +m[2]! > 65535 || +m[3]! > 65535) throw new Error("SRV 값은 '우선순위 가중치 포트 주소' 순서로 적어 주세요. (예: 0 5 25565 play.example.com)");
    return { type: r.type, name, ttl: r.ttl ?? 1, data: { priority: +m[1]!, weight: +m[2]!, port: +m[3]!, target: m[4] }, comment: r.comment?.slice(0, 100) };
  }
  if (r.type === "CAA") {
    const m = /^(\d+)\s+(issue|issuewild|iodef)\s+"?([^"]+)"?$/i.exec(content);
    if (!m) throw new Error("CAA 값은 '0 issue letsencrypt.org' 처럼 적어 주세요.");
    return { type: r.type, name, ttl: r.ttl ?? 1, data: { flags: +m[1]!, tag: m[2]!.toLowerCase(), value: m[3] }, comment: r.comment?.slice(0, 100) };
  }
  return {
    type: r.type, name, content, ttl: r.ttl ?? 1, proxied: canProxy ? !!r.proxied : undefined,
    ...(r.type === "MX" ? { priority: r.priority ?? 10 } : {}), ...(r.data ? { data: r.data } : {}), comment: r.comment?.slice(0, 100),
  };
}

export async function createRecord(zoneId: string, user: U, r: RecInput) {
  const z = await zoneAccess(zoneId, user, true);
  return cf<DnsRec>("POST", `/zones/${cfz(z)}/dns_records`, recBody(z, r));
}
export async function updateRecord(zoneId: string, user: U, recordId: string, r: RecInput) {
  const z = await zoneAccess(zoneId, user, true);
  return cf<DnsRec>("PUT", `/zones/${cfz(z)}/dns_records/${encodeURIComponent(recordId)}`, recBody(z, r));
}
export async function deleteRecord(zoneId: string, user: U, recordId: string) {
  const z = await zoneAccess(zoneId, user, true);
  await cf("DELETE", `/zones/${cfz(z)}/dns_records/${encodeURIComponent(recordId)}`);
}

// ───── 설정 (SSL · 보안 단계 · 캐시 · 속도) ─────
export const SETTING_KEYS = [
  "ssl", "always_use_https", "min_tls_version", "automatic_https_rewrites", "tls_1_3", "security_level", "browser_check",
  "development_mode", "brotli", "http3", "0rtt", "ipv6", "websockets", "email_obfuscation", "hotlink_protection", "always_online", "early_hints", "rocket_loader",
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export async function zoneSettings(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user);
  const all = await cf<{ id: string; value: unknown; editable: boolean }[]>("GET", `/zones/${cfz(z)}/settings`);
  const pick = Object.fromEntries(all.filter((s) => (SETTING_KEYS as readonly string[]).includes(s.id)).map((s) => [s.id, s.value]));
  const bots = await cf<{ fight_mode?: boolean; ai_bots_protection?: string }>("GET", `/zones/${cfz(z)}/bot_management`).catch(() => ({ fight_mode: undefined, ai_bots_protection: undefined }));
  const dnssec = await cf<{ status: string; ds?: string }>("GET", `/zones/${cfz(z)}/dnssec`).catch(() => ({ status: "unknown" }));
  return { settings: pick, botFight: !!bots.fight_mode, aiBots: bots.ai_bots_protection === "block", dnssec };
}

export async function setSetting(zoneId: string, user: U, key: SettingKey, value: string | number) {
  const z = await zoneAccess(zoneId, user, true);
  if (!(SETTING_KEYS as readonly string[]).includes(key)) throw new Error("바꿀 수 없는 설정이에요.");
  await cf("PATCH", `/zones/${cfz(z)}/settings/${key}`, { value });
  if (z.workspaceId) await audit(z.workspaceId, user.id, "zone.setting", { target: zoneId, meta: { key, value } });
}

export async function setBotFight(zoneId: string, user: U, on: boolean) {
  const z = await zoneAccess(zoneId, user, true);
  await cf("PUT", `/zones/${cfz(z)}/bot_management`, { fight_mode: on });
}

export async function purgeCache(zoneId: string, user: U, files?: string[]) {
  const z = await zoneAccess(zoneId, user, true);
  await cf("POST", `/zones/${cfz(z)}/purge_cache`, files?.length ? { files: files.slice(0, 30) } : { purge_everything: true });
}

// ───── 방화벽 · 속도 제한 · 리디렉션 (Cloudflare Rulesets) ─────
const IP_RE = /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$|^[0-9a-f:]+(\/\d{1,3})?$/i;
const CC_RE = /^[A-Z]{2}$/;
const quote = (s: string) => `"${s.replace(/["\\]/g, "")}"`;

function firewallRules(f: NonNullable<ZoneExtras["firewall"]>) {
  const rules: { action: string; expression: string; description: string; enabled: boolean; action_parameters?: Record<string, unknown> }[] = [];
  // 허용 IP 는 맨 앞에서 나머지 방화벽 규칙을 건너뛴다
  if (f.allowIps?.length) rules.push({ action: "skip", action_parameters: { ruleset: "current" }, expression: `(ip.src in {${f.allowIps.join(" ")}})`, description: "Audest: 허용 IP", enabled: true });
  if (f.blockIps?.length) rules.push({ action: "block", expression: `(ip.src in {${f.blockIps.join(" ")}})`, description: "Audest: 막은 IP", enabled: true });
  if (f.blockCountries?.length) rules.push({ action: "block", expression: `(ip.geoip.country in {${f.blockCountries.map(quote).join(" ")}})`, description: "Audest: 막은 나라", enabled: true });
  if (f.challengeCountries?.length) rules.push({ action: "managed_challenge", expression: `(ip.geoip.country in {${f.challengeCountries.map(quote).join(" ")}})`, description: "Audest: 확인할 나라", enabled: true });
  if (f.blockPaths?.length) rules.push({ action: "block", expression: `(${f.blockPaths.map((p) => `starts_with(http.request.uri.path, ${quote(p)})`).join(" or ")})`, description: "Audest: 막은 경로", enabled: true });
  return rules;
}

async function putPhase(cfZoneId: string, phase: string, rules: unknown[]) {
  await cf("PUT", `/zones/${cfZoneId}/rulesets/phases/${phase}/entrypoint`, { rules });
}

export async function setFirewall(zoneId: string, user: U, f: NonNullable<ZoneExtras["firewall"]>) {
  const z = await zoneAccess(zoneId, user, true);
  const clean = {
    blockIps: [...new Set((f.blockIps ?? []).map((x) => x.trim()).filter(Boolean))].slice(0, 200),
    allowIps: [...new Set((f.allowIps ?? []).map((x) => x.trim()).filter(Boolean))].slice(0, 200),
    blockCountries: [...new Set((f.blockCountries ?? []).map((x) => x.trim().toUpperCase()).filter(Boolean))],
    challengeCountries: [...new Set((f.challengeCountries ?? []).map((x) => x.trim().toUpperCase()).filter(Boolean))],
    blockPaths: [...new Set((f.blockPaths ?? []).map((x) => x.trim()).filter((x) => x.startsWith("/")))].slice(0, 20),
  };
  const badIp = [...clean.blockIps, ...clean.allowIps].find((x) => !IP_RE.test(x));
  if (badIp) throw new Error(`IP 형식이 맞지 않아요: ${badIp}`);
  const badCc = [...clean.blockCountries, ...clean.challengeCountries].find((x) => !CC_RE.test(x));
  if (badCc) throw new Error(`나라 코드는 영문 두 글자예요 (예: CN, RU): ${badCc}`);
  await putPhase(cfz(z), "http_request_firewall_custom", firewallRules(clean));
  await saveExtras(z, { firewall: clean });
  if (z.workspaceId) await audit(z.workspaceId, user.id, "zone.firewall", { target: zoneId, meta: { name: z.name } });
}

export async function setRateLimit(zoneId: string, user: U, r: NonNullable<ZoneExtras["rateLimit"]>) {
  const z = await zoneAccess(zoneId, user, true);
  if (!r.path.startsWith("/")) throw new Error("경로는 / 로 시작해야 해요.");
  const requests = Math.max(5, Math.min(10_000, Math.round(r.requests)));
  const rules = r.on ? [{
    action: r.action, description: "Audest: 속도 제한", enabled: true,
    expression: `starts_with(http.request.uri.path, ${quote(r.path)})`,
    ratelimit: { characteristics: ["ip.src", "cf.colo.id"], period: 10, requests_per_period: requests, mitigation_timeout: 10 },
  }] : [];
  await putPhase(cfz(z), "http_ratelimit", rules);
  await saveExtras(z, { rateLimit: { ...r, requests } });
}

export async function setRedirects(zoneId: string, user: U, list: NonNullable<ZoneExtras["redirects"]>) {
  const z = await zoneAccess(zoneId, user, true);
  if (z.extras.maintenance && list.length > 9) throw new Error("점검 화면을 켠 동안에는 리디렉션을 9개까지 쓸 수 있어요.");
  const clean = list.slice(0, 10).map((x) => ({ from: x.from.trim(), to: x.to.trim(), code: x.code === 302 ? 302 : 301 } as const));
  for (const x of clean) {
    if (!x.from.startsWith("/")) throw new Error(`'${x.from}': 원래 주소는 / 로 시작하는 경로로 적어 주세요.`);
    if (!/^https?:\/\//.test(x.to)) throw new Error(`'${x.to}': 보낼 주소는 https:// 로 시작해야 해요.`);
  }
  await putPhase(cfz(z), "http_request_dynamic_redirect", redirectRules(z.id, z.name, clean, z.extras.maintenance));
  await saveExtras(z, { redirects: clean });
}
/** 점검 화면과 리디렉션은 한 묶음이라 늘 함께 보낸다. 점검이 맨 앞에서 먼저 걸린다 */
export function redirectRules(id: string, name: string, list: NonNullable<ZoneExtras["redirects"]>, m: ZoneExtras["maintenance"]) {
  const hosts = `(http.host eq ${quote(name)} or http.host eq ${quote(`www.${name}`)})`;
  const go = (description: string, expression: string, code: number, to: string, keep: boolean) => ({ action: "redirect", description, enabled: true, expression, action_parameters: { from_value: { status_code: code, target_url: { value: to }, preserve_query_string: keep } } });
  return [
    ...(m ? [go("Audest: 점검 화면", `${hosts}${m.allowIps.length ? ` and not ip.src in {${m.allowIps.join(" ")}}` : ""}`, 302, domainUrl(`/m/${id}`), false)] : []),
    ...list.map((x) => go(`Audest: ${x.from} → ${x.to}`, `${hosts} and http.request.uri.path eq ${quote(x.from)}`, x.code, x.to, true)),
  ];
}
/** 점검 화면 켜고 끄기. null 이면 끈다 */
export async function setMaintenance(zoneId: string, user: U, m: { title: string; text: string; allowIps: string[] } | null) {
  const z = await zoneAccess(zoneId, user, true), id = cfz(z), list = z.extras.redirects ?? [];
  const next = m && { title: m.title.trim().slice(0, 60) || "잠시 점검하고 있어요", text: m.text.trim().slice(0, 500), allowIps: [...new Set(m.allowIps.map((x) => x.trim()).filter(Boolean))].slice(0, 20) };
  if (next) {
    const bad = next.allowIps.find((x) => !IP_RE.test(x)); if (bad) throw new Error(`IP 형식이 맞지 않아요: ${bad}`);
    if (list.length > 9) throw new Error("리디렉션이 10개면 점검 화면을 켤 수 없어요. 하나를 지운 뒤 다시 켜 주세요.");
    const root = (await cf<DnsRec[]>("GET", `/zones/${id}/dns_records?name=${encodeURIComponent(z.name)}&per_page=100`)).filter((r) => ["A", "AAAA", "CNAME"].includes(r.type));
    if (!root.length || root.some((r) => !r.proxied)) throw new Error("DNS에서 웹사이트 레코드(@)의 프록시를 켜야 쓸 수 있어요.");
  }
  await putPhase(id, "http_request_dynamic_redirect", redirectRules(z.id, z.name, list, next ?? undefined));
  await saveExtras(z, { maintenance: next ?? undefined });
  if (z.workspaceId) await audit(z.workspaceId, user.id, "zone.maintenance", { target: zoneId, meta: { name: z.name, on: !!next } });
}
/** AI 학습용으로 글과 그림을 모아 가는 로봇 막기 */
export async function setAiBots(zoneId: string, user: U, block: boolean) {
  const z = await zoneAccess(zoneId, user, true); await cf("PUT", `/zones/${cfz(z)}/bot_management`, { ai_bots_protection: block ? "block" : "disabled" });
}

/** 공격받을 때: 모든 방문자를 잠깐 확인하는 모드 (Under Attack) */
export async function setUnderAttack(zoneId: string, user: U, on: boolean) {
  const z = await zoneAccess(zoneId, user, true);
  await cf("PATCH", `/zones/${cfz(z)}/settings/security_level`, { value: on ? "under_attack" : "medium" });
  if (z.workspaceId) await audit(z.workspaceId, user.id, "zone.under_attack", { target: zoneId, meta: { on } });
}

/** 값이 undefined 인 것은 지운다. 그 사이 바뀐 다른 설정을 덮어쓰지 않게 최신 값에 합친다 */
export async function saveExtras(z: ZoneRow, patch: Partial<ZoneExtras>): Promise<ZoneRow> {
  return db.transaction(async (tx) => {
    const [cur] = await tx.select().from(t.dnsZones).where(eq(t.dnsZones.id, z.id)).for("update");
    const [row] = await tx.update(t.dnsZones).set({ extras: JSON.parse(JSON.stringify({ ...cur!.extras, ...patch })) as ZoneExtras }).where(eq(t.dnsZones.id, z.id)).returning();
    return row!;
  });
}

export async function setMonitor(zoneId: string, user: U, on: boolean, path = "/") {
  const z = await zoneAccess(zoneId, user, true);
  await saveExtras(z, { monitor: { ...(z.extras.monitor ?? {}), on, path: path.startsWith("/") ? path : `/${path}` } });
}

// ───── 통계 (최근 7일) ─────
export async function zoneAnalytics(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user);
  const since = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10);
  const query = `query($zone: String!, $since: Date!) { viewer { zones(filter: { zoneTag: $zone }) {
    httpRequests1dGroups(limit: 7, filter: { date_geq: $since }, orderBy: [date_ASC]) {
      dimensions { date } sum { requests cachedRequests bytes threats pageViews countryMap { clientCountryName requests } } uniq { uniques }
    } } } }`;
  const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", headers: { Authorization: `Bearer ${env("CF_API_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { zone: cfz(z), since } }), signal: AbortSignal.timeout(10_000),
  });
  type Day = { dimensions: { date: string }; sum: { requests: number; cachedRequests: number; bytes: number; threats: number; pageViews: number; countryMap: { clientCountryName: string; requests: number }[] }; uniq: { uniques: number } };
  const j = (await res.json()) as { data?: { viewer: { zones: { httpRequests1dGroups: Day[] }[] } }; errors?: { message: string }[] };
  const days = j.data?.viewer.zones[0]?.httpRequests1dGroups ?? [];
  const countries = new Map<string, number>();
  for (const d of days) for (const c of d.sum.countryMap) countries.set(c.clientCountryName, (countries.get(c.clientCountryName) ?? 0) + c.requests);
  return {
    days: days.map((d) => ({ date: d.dimensions.date, requests: d.sum.requests, cached: d.sum.cachedRequests, bytes: d.sum.bytes, threats: d.sum.threats, visitors: d.uniq.uniques, pageViews: d.sum.pageViews })),
    countries: [...countries.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([code, requests]) => ({ code, requests })),
    error: j.errors?.[0]?.message ?? null,
  };
}

// ───── 메일 전달 (Cloudflare Email Routing) ─────
type Rule = { id: string; name?: string; enabled: boolean; matchers: { type: string; field?: string; value?: string }[]; actions: { type: string; value?: string[] }[] };

export async function mailRouting(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user);
  const status = await cf<{ enabled: boolean; status?: string }>("GET", `/zones/${cfz(z)}/email/routing`).catch(() => ({ enabled: false }));
  const rules = status.enabled ? await cf<Rule[]>("GET", `/zones/${cfz(z)}/email/routing/rules`).catch(() => [] as Rule[]) : [];
  const dests = await cf<{ email: string; verified: string | null }[]>("GET", `/accounts/${env("CF_ACCOUNT_ID")}/email/routing/addresses?per_page=100`).catch(() => []);
  return {
    enabled: status.enabled,
    forwards: rules.filter((r) => r.matchers.some((m) => m.type === "literal") && r.actions.some((a) => a.type === "forward"))
      .map((r) => ({ id: r.id, from: r.matchers.find((m) => m.type === "literal")?.value ?? "", to: r.actions.find((a) => a.type === "forward")?.value?.[0] ?? "", enabled: r.enabled })),
    // 확인된 주소 목록은 계정 전체 것이라, 이 도메인이 전달하는 주소만 골라 준다 (다른 손님 이메일이 보이지 않게)
    verified: dests.filter((d) => d.verified && rules.some((r) => r.actions.some((a) => a.value?.includes(d.email)))).map((d) => d.email),
  };
}

export async function enableMailRouting(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user, true);
  await cf("POST", `/zones/${cfz(z)}/email/routing/dns`).catch(async () => cf("POST", `/zones/${cfz(z)}/email/routing/enable`));
}

/** 받을 주소(@내도메인) → 보낼 곳(내 Gmail 등). 보낼 곳은 Cloudflare 가 보내는 확인 메일을 눌러야 동작한다 */
export async function addForward(zoneId: string, user: U, local: string, to: string) {
  const z = await zoneAccess(zoneId, user, true);
  const from = `${local.trim().toLowerCase().replace(/@.*$/, "")}@${z.name}`;
  if (!/^[a-z0-9._+-]{1,64}@/.test(from)) throw new Error("받을 주소 앞부분을 확인해 주세요.");
  const dest = to.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dest)) throw new Error("보낼 곳 이메일을 확인해 주세요.");
  await cf("POST", `/accounts/${env("CF_ACCOUNT_ID")}/email/routing/addresses`, { email: dest }).catch(() => undefined);
  await cf("POST", `/zones/${cfz(z)}/email/routing/rules`, {
    name: `${from} → ${dest}`, enabled: true,
    matchers: [{ type: "literal", field: "to", value: from }], actions: [{ type: "forward", value: [dest] }],
  });
}

/** 나머지 모든 주소(*@내도메인)를 한 곳으로 받기. to 가 비면 끄기 */
export async function setCatchAll(zoneId: string, user: U, to: string | null) {
  const z = await zoneAccess(zoneId, user, true);
  if (to) {
    const dest = to.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dest)) throw new Error("보낼 곳 이메일을 확인해 주세요.");
    await cf("POST", `/accounts/${env("CF_ACCOUNT_ID")}/email/routing/addresses`, { email: dest }).catch(() => undefined);
    await cf("PUT", `/zones/${cfz(z)}/email/routing/rules/catch_all`, { enabled: true, matchers: [{ type: "all" }], actions: [{ type: "forward", value: [dest] }] });
  } else {
    await cf("PUT", `/zones/${cfz(z)}/email/routing/rules/catch_all`, { enabled: false, matchers: [{ type: "all" }], actions: [{ type: "drop" }] });
  }
}

export async function removeForward(zoneId: string, user: U, ruleId: string) {
  const z = await zoneAccess(zoneId, user, true);
  await cf("DELETE", `/zones/${cfz(z)}/email/routing/rules/${encodeURIComponent(ruleId)}`);
}

// ───── 상태 확인 (워커가 5분마다) ─────
export async function runZoneMonitors() {
  const rows = await db.select().from(t.dnsZones).where(and(eq(t.dnsZones.status, "ACTIVE")));
  for (const z of rows) {
    if (z.extras.failover) {
      const { runFailover } = await import("./edge"), moved = await runFailover(z).catch((e) => { console.error("[failover]", z.name, e); return null; });
      const owner = moved && await db.query.users.findFirst({ where: eq(t.users.id, z.ownerId) });
      if (owner) {
        const { sendMail, button } = await import("./mail"), { domainUrl } = await import("./env");
        await sendMail(owner.email, moved === "backup" ? `예비 서버로 넘겼어요: ${z.name}` : `원래 서버로 돌아왔어요: ${z.name}`, `${moved === "backup" ? `원래 서버가 응답하지 않아서 ${z.name} 을(를) 예비 서버로 넘겼어요. 원래 서버가 돌아오면 자동으로 되돌려요.` : "원래 서버가 다시 응답해서 되돌렸어요."}${button(domainUrl(`/domains/${z.id}`), "도메인 열기")}`).catch(() => undefined);
      }
    }
    const m = z.extras.monitor;
    if (!m?.on) continue;
    const started = Date.now();
    // 손님 도메인이 우리 내부 주소를 가리켜도 들어가지 않게 먼저 확인한다
    const url = await assertPublicUrl(`https://${z.name}${m.path ?? "/"}`).catch(() => null);
    const r = url && await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) }).catch(() => null);
    const ok = !!r && r.status < 500;
    const next = { ...m, lastOk: ok, lastAt: new Date().toISOString(), lastMs: Date.now() - started, lastStatus: r?.status ?? 0, downSince: ok ? undefined : m.downSince ?? new Date().toISOString() };
    await saveExtras(z, { monitor: next });
    // 방금 내려갔을 때 · 다시 올라왔을 때만 알린다
    if (m.lastOk !== undefined && m.lastOk !== ok) {
      const owner = await db.query.users.findFirst({ where: eq(t.users.id, z.ownerId) });
      if (owner) {
        const { sendMail, button } = await import("./mail");
        const { domainUrl } = await import("./env");
        await sendMail(owner.email, ok ? `사이트가 다시 열려요: ${z.name}` : `사이트에 접속이 안 돼요: ${z.name}`,
          `${ok ? "사이트가 다시 정상으로 응답해요." : `사이트가 응답하지 않아요 (상태 ${r?.status ?? "연결 실패"}). 서버가 켜져 있는지 확인해 주세요.`}${button(domainUrl(`/domains/${z.id}`), "도메인 열기")}`).catch(() => undefined);
      }
    }
  }
}
