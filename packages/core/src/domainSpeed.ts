// 도메인의 캐시 · 속도 · 크롤러 · HTTPS 기억 · 서버 포트. 모두 방문자와 서버 사이(가장자리)에서 하고, 손님 서버의 파일은 바꾸지 않는다.
import type { ZoneExtras } from "@aude/db/schema";
import { cf } from "./cloudflare";
import { BOTS, isBot, type BotGroup } from "./crawlers";
import { env } from "./env";
import { HOST_RE } from "./hostnames";
import { audit } from "./workspaces";
import { putPhase, saveExtras, writeFirewall, zoneAccess, type DnsRec, type ZoneRow } from "./zones";

type U = { id: string; role?: string };
const ready = (z: ZoneRow) => { if (!z.cfZoneId || z.status !== "ACTIVE") throw new Error("네임서버를 연결한 뒤에 쓸 수 있어요."); return z.cfZoneId; };
const value = <T,>(id: string, p: string, d: T) => cf<{ value: T }>("GET", `/zones/${id}/${p}`).then((x) => x.value, () => d);
const note = (z: ZoneRow, u: U, action: string, meta: Record<string, unknown>) => (z.workspaceId ? audit(z.workspaceId, u.id, action, { target: z.id, meta: { name: z.name, ...meta } }) : Promise.resolve());

async function ask<T>(z: ZoneRow, select: string): Promise<T[]> {
  const now = Date.now(), at = (n: number) => new Date(n).toISOString(); // 무료로 볼 수 있는 기간은 하루다
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", { method: "POST", headers: { Authorization: `Bearer ${env("CF_API_TOKEN")}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ query: `query($z: String!, $a: Time!, $b: Time!) { viewer { zones(filter: { zoneTag: $z }) { httpRequestsAdaptiveGroups(limit: 1000, orderBy: [count_DESC], filter: { datetime_geq: $a, datetime_leq: $b }) { ${select} } } } }`, variables: { z: ready(z), a: at(now - 86_000_000), b: at(now) } }) });
  const j = (await r.json()) as { data?: { viewer: { zones: { httpRequestsAdaptiveGroups: T[] }[] } } | null; errors?: { message: string }[] };
  if (!j.data) { console.error("[zone stats]", j.errors?.[0]?.message); throw new Error("통계를 불러오지 못했어요."); } return j.data.viewer.zones[0]?.httpRequestsAdaptiveGroups ?? [];
}

// ───── 캐시 ─────
/** 캐시에서 보낸 것. expired · revalidated 도 서버가 파일을 다시 보내지 않았거나 한 번만 보낸 것이다 */
const HIT = new Set(["hit", "stale", "updating", "revalidated"]), FILE = new Set([...HIT, "miss", "expired"]);
export function cacheRate(rows: { count: number; status: string }[]) {
  const sum = (f: (s: string) => boolean) => rows.filter((r) => f(r.status)).reduce((a, r) => a + r.count, 0), hit = sum((s) => HIT.has(s)), files = sum((s) => FILE.has(s)), all = sum(() => true);
  return { hit, miss: files - hit, skipped: all - files, rate: files ? Math.round((hit / files) * 100) : null };
}
export async function cacheOf(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user), id = ready(z);
  const [tiered, rows] = await Promise.all([value(id, "cache/tiered_cache_smart_topology_enable", "off"), ask<{ count: number; sum: { edgeResponseBytes: number }; dimensions: { cacheStatus: string; clientRequestPath: string } }>(z, "count sum { edgeResponseBytes } dimensions { cacheStatus clientRequestPath }").catch(() => null)]);
  const paths = new Map<string, number>(); for (const r of rows ?? []) if (["miss", "dynamic", "expired"].includes(r.dimensions.cacheStatus)) paths.set(r.dimensions.clientRequestPath, (paths.get(r.dimensions.clientRequestPath) ?? 0) + r.count);
  return { tiered: tiered === "on", stats: rows && { ...cacheRate(rows.map((r) => ({ count: r.count, status: r.dimensions.cacheStatus }))), top: [...paths].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([path, count]) => ({ path, count })) } };
}
/** 세계 곳곳의 캐시가 서버 대신 가까운 큰 캐시에 먼저 물어본다 */
export async function setTiered(zoneId: string, user: U, on: boolean) {
  const z = await zoneAccess(zoneId, user, true), id = ready(z), v = { value: on ? "on" : "off" };
  if (on) await cf("PATCH", `/zones/${id}/argo/tiered_caching`, v).catch(() => undefined); // 요금제에 따라 처음부터 켜져 있다
  await cf("PATCH", `/zones/${id}/cache/tiered_cache_smart_topology_enable`, v); await note(z, user, "zone.setting", { key: "tiered_cache", value: v.value });
}
/** 폴더째 비우기. "/images/" 나 "blog.내도메인/img/" */
export async function purgeFolders(zoneId: string, user: U, list: string[]) {
  const z = await zoneAccess(zoneId, user, true), id = ready(z);
  const prefixes = list.map((x) => x.trim().replace(/^https?:\/\//i, "")).filter(Boolean).slice(0, 30).map((x) => (x.startsWith("/") ? `${z.name}${x}` : x).replace(/[?#].*$/, ""));
  if (!prefixes.length) throw new Error("비울 폴더를 적어 주세요.");
  const bad = prefixes.find((x) => { const h = x.split("/")[0]!.toLowerCase(); return (h !== z.name && !h.endsWith(`.${z.name}`)) || /\s/.test(x); }); if (bad) throw new Error(`${z.name} 안의 주소만 비울 수 있어요: ${bad}`);
  await cf("POST", `/zones/${id}/purge_cache`, { prefixes });
}

// ───── 속도 ─────
type Report = { state: string; performanceScore: number; fcp: number; lcp: number; tbt: number; cls: number; ttfb: number; error?: { code: string } };
type SpeedTest = { id: string; date: string; mobileReport?: Report; desktopReport?: Report };
export type SpeedSide = { state: "running" | "done" | "failed"; score: number; ttfb: number; fcp: number; lcp: number; tbt: number; cls: number };
const side = (r?: Report): SpeedSide => ({ state: !r || ["RUNNING", "QUEUED", "PENDING"].includes(r.state) ? "running" : r.state === "COMPLETE" ? "done" : "failed", score: !r ? 0 : Math.round(r.performanceScore <= 1 ? r.performanceScore * 100 : r.performanceScore), ttfb: r?.ttfb ?? 0, fcp: r?.fcp ?? 0, lcp: r?.lcp ?? 0, tbt: r?.tbt ?? 0, cls: r?.cls ?? 0 });
const testAt = (z: ZoneRow) => `/zones/${ready(z)}/speed_api/pages/${encodeURIComponent(`${z.name}/`)}/tests`;
const show = (x: SpeedTest) => ({ id: x.id, date: x.date, mobile: side(x.mobileReport), desktop: side(x.desktopReport) });
export async function speedOf(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user), id = ready(z);
  const [brain, fonts, h2, tests] = await Promise.all([value(id, "settings/speed_brain", "off"), value(id, "settings/fonts", "off"), value<string | number>(id, "settings/origin_max_http_version", "2"), cf<SpeedTest[]>("GET", testAt(z)).catch(() => [] as SpeedTest[])]);
  return { brain: brain === "on", fonts: fonts === "on", originH2: String(h2) === "2", tests: (tests ?? []).slice(0, 10).map(show) };
}
export async function setSpeed(zoneId: string, user: U, key: "speed_brain" | "fonts" | "origin_h2", on: boolean) {
  const z = await zoneAccess(zoneId, user, true), id = ready(z);
  await cf("PATCH", key === "origin_h2" ? `/zones/${id}/settings/origin_max_http_version` : `/zones/${id}/settings/${key}`, { value: key === "origin_h2" ? (on ? "2" : "1") : on ? "on" : "off" }); await note(z, user, "zone.setting", { key, value: on });
}
/** 도쿄에서 첫 화면을 열어 휴대폰과 PC 점수를 잰다 (무료 횟수가 정해져 있다) */
export async function startSpeedTest(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user, true);
  return show(await cf<SpeedTest>("POST", testAt(z), { region: "asia-northeast1" }).catch((e) => { throw new Error(/quota|limit|remaining/i.test(String(e)) ? "이번 달에 잴 수 있는 횟수를 다 썼어요." : "측정을 시작하지 못했어요. 잠시 뒤에 다시 해 주세요."); }));
}

// ───── 크롤러 ─────
export async function crawlersOf(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user), id = ready(z);
  const [bm, rows] = await Promise.all([cf<{ ai_training?: string }>("GET", `/zones/${id}/bot_management`).catch(() => ({ ai_training: undefined })), ask<{ count: number; dimensions: { userAgent: string } }>(z, "count dimensions { userAgent }").catch(() => null)]);
  const seen: Record<string, number> = {}; for (const r of rows ?? []) { const b = isBot(r.dimensions.userAgent); if (b) seen[b] = (seen[b] ?? 0) + r.count; }
  const rl = z.extras.rateLimit; return { blocked: z.extras.crawlers ?? [], seen: rows ? seen : null, noTrain: bm.ai_training === "disallow", noindex: z.extras.rules?.noindex ?? [], limit: rl?.on && rl.bots ? rl.requests : null, limitTaken: !!rl?.on && !rl.bots };
}
/** 막을 로봇을 정한다. 이름(User-Agent)으로 고르므로 이름을 속이는 로봇은 '나쁜 봇 막기'가 맡는다 */
export async function setCrawlers(zoneId: string, user: U, ids: string[]) {
  const z = await zoneAccess(zoneId, user, true); ready(z); const crawlers = BOTS.filter((b) => ids.includes(b.id)).map((b) => b.id);
  await writeFirewall(z, z.extras.firewall ?? {}, crawlers); await saveExtras(z, { crawlers: crawlers.length ? crawlers : undefined }); await note(z, user, "zone.crawlers", { blocked: crawlers });
}
/** 한 묶음(예: AI 학습 로봇)을 통째로 막거나 풀기 */
export async function setCrawlerGroup(zoneId: string, user: U, group: BotGroup, block: boolean) {
  const z = await zoneAccess(zoneId, user, true), inside = BOTS.filter((b) => b.group === group).map((b) => b.id), rest = (z.extras.crawlers ?? []).filter((x) => !inside.includes(x)); await setCrawlers(zoneId, user, block ? [...rest, ...inside] : rest);
}
/** AI 학습에 쓰지 말라고 알리기. 막지는 않아서 검색에는 그대로 나온다 */
export async function setNoTrain(zoneId: string, user: U, on: boolean) { const z = await zoneAccess(zoneId, user, true); await cf("PUT", `/zones/${ready(z)}/bot_management`, { ai_training: on ? "disallow" : "disabled" }); await note(z, user, "zone.setting", { key: "ai_training", value: on }); }

// ───── HTTPS 기억시키기 (HSTS) ─────
type Hsts = { strict_transport_security?: { enabled?: boolean; max_age?: number; include_subdomains?: boolean } };
export async function hstsOf(zoneId: string, user: U) { const z = await zoneAccess(zoneId, user), h = (await value<Hsts>(ready(z), "settings/security_header", {})).strict_transport_security; return { on: !!h?.enabled, days: Math.round((h?.max_age ?? 0) / 86_400), subs: !!h?.include_subdomains }; }
export async function setHsts(zoneId: string, user: U, p: { on: boolean; days: number; subs: boolean }) {
  const z = await zoneAccess(zoneId, user, true), id = ready(z);
  if (p.on && (await value(id, "settings/always_use_https", "off")) !== "on") throw new Error("'항상 HTTPS로 보내기'를 먼저 켜 주세요.");
  await cf("PATCH", `/zones/${id}/settings/security_header`, { value: { strict_transport_security: { enabled: p.on, max_age: p.on ? [30, 180, 365].includes(p.days) ? p.days * 86_400 : 30 * 86_400 : 0, include_subdomains: p.on && p.subs, preload: false, nosniff: p.on } } });
  await note(z, user, "zone.setting", { key: "hsts", value: p.on });
}

// ───── 서버 포트 바꾸기 ─────
/** 방문자는 포트를 적지 않고, 우리가 서버의 다른 포트로 이어 준다. 프록시를 켠 레코드에만 걸린다 */
export async function setPorts(zoneId: string, user: U, list: { host: string; port: number }[]) {
  const z = await zoneAccess(zoneId, user, true), id = ready(z), ports: NonNullable<NonNullable<ZoneExtras["rules"]>["ports"]> = [];
  for (const x of list.slice(0, 10)) {
    const n = x.host.trim().toLowerCase(), host = !n || n === "@" || n === z.name ? z.name : n.endsWith(`.${z.name}`) ? n : `${n}.${z.name}`;
    if (!HOST_RE.test(host)) throw new Error(`이름을 확인해 주세요: ${x.host}`); if (!Number.isInteger(x.port) || x.port < 1 || x.port > 65_535) throw new Error("포트는 1부터 65535까지 쓸 수 있어요."); if (ports.some((p) => p.host === host)) throw new Error(`${host} 이(가) 두 번 들어 있어요.`);
    const recs = (await cf<DnsRec[]>("GET", `/zones/${id}/dns_records?name=${encodeURIComponent(host)}&per_page=100`)).filter((r) => ["A", "AAAA", "CNAME"].includes(r.type));
    if (!recs.length) throw new Error(`${host} 의 DNS 레코드가 없어요. 먼저 넣어 주세요.`); if (recs.some((r) => !r.proxied)) throw new Error(`${host} 의 프록시를 켜야 쓸 수 있어요.`);
    ports.push({ host, port: x.port });
  }
  await putPhase(id, "http_request_origin", ports.map((p) => ({ action: "route", enabled: true, description: `Audest: ${p.host} → ${p.port}`, expression: `http.host eq "${p.host}"`, action_parameters: { origin: { port: p.port } } })));
  await saveExtras(z, { rules: { ...z.extras.rules, ports } }); await note(z, user, "zone.ports", { ports });
}
