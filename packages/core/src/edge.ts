// Audest Domains 의 나머지 기능: 저장소 파일로 사이트 열기 · 규칙(캐시, 헤더, 주소 바꾸기) · DDNS · 예비 서버 · 막은 요청 기록
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import https from "node:https";
import http from "node:http";
import path from "node:path";
import { db, t, eq, and, asc, desc } from "@aude/db";
import type { ZoneExtras } from "@aude/db/schema";
import { cf } from "./cloudflare";
import { env } from "./env";
import { sha256 } from "./security";
import { assertPublicHost, isPrivateIp } from "./netGuard";
import { hostTaken, HOST_RE } from "./hostnames";
import { contentType, ownDomains, siteDnsTarget } from "./sites";
import { webDirect } from "./shieldEdge";
import { saveExtras, zoneAccess, type DnsRec, type ZoneRow } from "./zones";
import { bucketBy, type Bucket, type Obj } from "./s3/store";

type U = { id: string; role?: string };
const cfz = (z: ZoneRow) => { if (!z.cfZoneId || z.status !== "ACTIVE") throw new Error("네임서버를 연결한 뒤에 쓸 수 있어요."); return z.cfZoneId; };
/** "@", "blog", "blog.example.com" → 전체 이름 */
function hostIn(z: ZoneRow, raw: string) {
  const n = raw.trim().toLowerCase().replace(/\.$/, ""), h = !n || n === "@" || n === z.name ? z.name : n.endsWith(`.${z.name}`) ? n : `${n}.${z.name}`;
  if (!HOST_RE.test(h)) throw new Error("주소를 확인해 주세요. 영문, 숫자, -를 쓸 수 있어요."); return h;
}
const recordsOf = (cfId: string, name: string) => cf<DnsRec[]>("GET", `/zones/${cfId}/dns_records?name=${encodeURIComponent(name)}&per_page=100`);

// ───── 사이트: 저장소의 파일을 내 도메인으로 ─────
export type BucketSite = typeof t.bucketSites.$inferSelect;
/** 손님 사이트가 가리킬 우리 서버 이름. 서버 IP 가 바뀌어도 따라가게 이름으로 잇는다 */
function siteTarget(): string {
  const c = siteDnsTarget().cname; if (c) return c;
  const own = (() => { try { return new URL(process.env.MARKETING_URL ?? "").hostname; } catch { return ""; } })();
  if (webDirect() && own.includes(".")) return own; throw new Error("사이트 서버 주소가 아직 준비되지 않았어요. 고객지원에 알려 주세요.");
}
export const listBucketSites = (userId: string) => db.select({ id: t.bucketSites.id, hostname: t.bucketSites.hostname, prefix: t.bucketSites.prefix, spa: t.bucketSites.spa, bucket: t.storageBuckets.name, zoneId: t.bucketSites.zoneId, createdAt: t.bucketSites.createdAt }).from(t.bucketSites).innerJoin(t.storageBuckets, eq(t.storageBuckets.id, t.bucketSites.bucketId)).where(eq(t.storageBuckets.userId, userId)).orderBy(desc(t.bucketSites.createdAt));
const cleanPrefix = (p?: string) => { const s = (p ?? "").trim().replace(/^\/+|\/+$/g, ""); return s ? `${s}/` : ""; };
export async function connectBucket(user: U, b: { zoneId: string; name: string; bucket: string; prefix?: string; spa: boolean }) {
  const z = await zoneAccess(b.zoneId, user, true), cfId = cfz(z), bucket = await bucketBy(b.bucket, user.id), hostname = hostIn(z, b.name), target = siteTarget();
  if (await hostTaken(hostname)) throw new Error("이미 다른 서버나 사이트에 연결된 주소예요.");
  if ((await recordsOf(cfId, hostname)).some((r) => ["A", "AAAA", "CNAME"].includes(r.type))) throw new Error(`${hostname} 에 이미 DNS 레코드가 있어요. DNS 탭에서 지운 뒤 다시 연결해 주세요.`);
  const [row] = await db.insert(t.bucketSites).values({ zoneId: z.id, bucketId: bucket.id, hostname, prefix: cleanPrefix(b.prefix), spa: b.spa }).onConflictDoNothing().returning(); if (!row) throw new Error("이미 연결된 주소예요.");
  try { const r = await cf<{ id: string }>("POST", `/zones/${cfId}/dns_records`, { type: "CNAME", name: hostname, content: target, proxied: true, ttl: 1, comment: "Audest 사이트 (자동)" }); await db.update(t.bucketSites).set({ recordId: r.id }).where(eq(t.bucketSites.id, row.id)); }
  catch (e) { await db.delete(t.bucketSites).where(eq(t.bucketSites.id, row.id)); throw e; }
  return { hostname };
}
async function myBucketSite(user: U, id: string) {
  const s = await db.query.bucketSites.findFirst({ where: eq(t.bucketSites.id, id) }), b = s && await db.query.storageBuckets.findFirst({ where: eq(t.storageBuckets.id, s.bucketId) });
  if (!s || b?.userId !== user.id) throw new Error("사이트를 찾을 수 없어요."); return s;
}
export async function updateBucketSite(user: U, id: string, p: { spa?: boolean; prefix?: string }) { await myBucketSite(user, id); await db.update(t.bucketSites).set({ ...(p.spa !== undefined ? { spa: p.spa } : {}), ...(p.prefix !== undefined ? { prefix: cleanPrefix(p.prefix) } : {}) }).where(eq(t.bucketSites.id, id)); }
export async function disconnectBucket(user: U, id: string) {
  const s = await myBucketSite(user, id), z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, s.zoneId) });
  if (z?.cfZoneId && s.recordId) await cf("DELETE", `/zones/${z.cfZoneId}/dns_records/${s.recordId}`).catch(() => undefined);
  await db.delete(t.bucketSites).where(eq(t.bucketSites.id, id));
}
/** 이 주소로 열 저장소. 우리 도메인 이름으로는 손님 파일을 열지 않는다 (로그인 쿠키) */
export async function bucketSiteForHost(host: string): Promise<{ site: BucketSite; bucket: Bucket } | null> {
  if (ownDomains().some((b) => host === b || host.endsWith(`.${b}`))) return null;
  const [r] = await db.select({ site: t.bucketSites, bucket: t.storageBuckets, banned: t.users.banned, gone: t.users.deletedAt }).from(t.bucketSites).innerJoin(t.storageBuckets, eq(t.storageBuckets.id, t.bucketSites.bucketId)).innerJoin(t.users, eq(t.users.id, t.storageBuckets.userId)).where(eq(t.bucketSites.hostname, host));
  return r && !r.banned && !r.gone ? { site: r.site, bucket: r.bucket } : null;
}
export type SiteHit = { to: string } | { file: Obj; type: string; status: number };
/** 주소에 맞는 파일. 폴더는 index.html, 없으면 404.html */
export async function bucketSiteFile(s: BucketSite, urlPath: string): Promise<SiteHit | null> {
  let rel: string; try { rel = decodeURIComponent(urlPath); } catch { return null; } if (rel.includes("\0")) return null;
  rel = path.posix.normalize(`/${rel}`).slice(1);
  const at = (k: string) => db.query.storageObjects.findFirst({ where: (o, { and, eq }) => and(eq(o.bucketId, s.bucketId), eq(o.key, s.prefix + k)) });
  const out = (file: Obj, status = 200): SiteHit => { const type = file.type === "application/octet-stream" ? contentType(file.key) : file.type; return { file, status, type: /^text\/|javascript|json/.test(type) && !/charset/i.test(type) ? `${type}; charset=utf-8` : type }; };
  const folder = rel === "" || rel.endsWith("/"), hit = folder ? await at(`${rel}index.html`) : (await at(rel)) ?? (await at(`${rel}.html`)); if (hit) return out(hit);
  // 상대 주소로 넣은 그림과 스타일이 깨지지 않게 폴더는 / 로 끝나게 한다
  if (!folder && await at(`${rel}/index.html`)) return { to: `/${rel.split("/").map(encodeURIComponent).join("/")}/` };
  if (s.spa && !path.posix.extname(rel)) { const i = await at("index.html"); if (i) return out(i); }
  const e = await at("404.html"); return e ? out(e, 404) : null;
}

// ───── 규칙: 캐시 · 응답 헤더 · 주소 바꾸기 ─────
type Rules = NonNullable<ZoneExtras["rules"]>;
const q = (s: string) => `"${s.replace(/["\\]/g, "")}"`;
const phase = (cfId: string, name: string, rules: unknown[]) => cf("PUT", `/zones/${cfId}/rulesets/phases/${name}/entrypoint`, { rules });
export const CACHE_TTLS = [7200, 86_400, 604_800, 2_592_000, 31_536_000];
const SECURE = { "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Referrer-Policy": "strict-origin-when-cross-origin", "Permissions-Policy": "camera=(), microphone=(), geolocation=()" };
export async function setRules(zoneId: string, user: U, p: Partial<Rules>) {
  const z = await zoneAccess(zoneId, user, true), cfId = cfz(z), next: Rules = { ...z.extras.rules };
  const pathOk = (s: string) => { const v = s.trim(); if (!v.startsWith("/") || v.length > 200 || /[\s"\\]/.test(v)) throw new Error(`'${s}': 경로는 / 로 시작하고 빈칸이 없어야 해요.`); return v; };
  if (p.cache) {
    next.cache = p.cache.slice(0, 10).map((r) => ({ path: pathOk(r.path), ttl: r.ttl && CACHE_TTLS.includes(r.ttl) ? r.ttl : 0 }));
    await phase(cfId, "http_request_cache_settings", next.cache.map((r) => ({ action: "set_cache_settings", enabled: true, description: `Audest: 캐시 ${r.path}`, expression: `http.request.uri.path wildcard ${q(r.path)}`, action_parameters: r.ttl ? { cache: true, edge_ttl: { mode: "override_origin", default: r.ttl }, browser_ttl: { mode: "override_origin", default: Math.min(r.ttl, 86_400) } } : { cache: false } })));
  }
  if (p.headers || p.secure !== undefined) {
    next.headers = (p.headers ?? next.headers ?? []).slice(0, 20).map((h) => ({ name: h.name.trim(), value: h.value.trim() })).filter((h) => h.name); next.secure = p.secure ?? next.secure ?? false;
    for (const h of next.headers) if (!/^[A-Za-z0-9-]{1,64}$/.test(h.name) || /^(set-cookie|content-length|content-encoding|transfer-encoding|connection|server|date|cf-.*)$/i.test(h.name) || !h.value || h.value.length > 1000 || /[\r\n]/.test(h.value)) throw new Error(`'${h.name}' 헤더는 넣을 수 없어요. 이름과 값을 확인해 주세요.`);
    const all = Object.fromEntries([...(next.secure ? Object.entries(SECURE) : []), ...next.headers.map((h) => [h.name, h.value])].map(([n, value]) => [n, { operation: "set", value }]));
    await phase(cfId, "http_response_headers_transform", Object.keys(all).length ? [{ action: "rewrite", enabled: true, description: "Audest: 응답 헤더", expression: "true", action_parameters: { headers: all } }] : []);
  }
  if (p.rewrites) {
    next.rewrites = p.rewrites.slice(0, 10).map((r) => ({ from: pathOk(r.from), to: pathOk(r.to) }));
    await phase(cfId, "http_request_transform", next.rewrites.map((r) => ({ action: "rewrite", enabled: true, description: `Audest: ${r.from} → ${r.to}`, expression: `http.request.uri.path eq ${q(r.from)}`, action_parameters: { uri: { path: { value: r.to } } } })));
  }
  await saveExtras(z, { rules: next }); return next;
}

// ───── DDNS: 집 IP 가 바뀌어도 주소가 따라온다 ─────
export async function listDdns(zoneId: string, user: U) { await zoneAccess(zoneId, user); return db.select({ id: t.zoneDdns.id, hostname: t.zoneDdns.hostname, lastIp: t.zoneDdns.lastIp, lastAt: t.zoneDdns.lastAt }).from(t.zoneDdns).where(eq(t.zoneDdns.zoneId, zoneId)).orderBy(asc(t.zoneDdns.createdAt)); }
export async function createDdns(zoneId: string, user: U, name: string) {
  const z = await zoneAccess(zoneId, user, true), cfId = cfz(z), hostname = hostIn(z, name);
  if ((await listDdns(zoneId, user)).length >= 10) throw new Error("도메인마다 10개까지 만들 수 있어요.");
  if ((await recordsOf(cfId, hostname)).some((r) => r.type === "CNAME")) throw new Error(`${hostname} 에 CNAME 레코드가 있어요. DNS에서 지운 뒤 다시 해 주세요.`);
  const key = `dd_${randomBytes(24).toString("base64url")}`, [row] = await db.insert(t.zoneDdns).values({ zoneId, hostname, keyHash: sha256(key) }).onConflictDoNothing().returning(); if (!row) throw new Error("이미 만든 주소예요."); return { key, hostname };
}
export async function deleteDdns(zoneId: string, user: U, id: string) { await zoneAccess(zoneId, user, true); await db.delete(t.zoneDdns).where(and(eq(t.zoneDdns.id, id), eq(t.zoneDdns.zoneId, zoneId))); }
/** 공유기나 컴퓨터가 부른다. 바뀐 것이 없으면 DNS 를 건드리지 않는다 */
export async function updateDdns(key: string, ip: string): Promise<{ changed: boolean; ip: string; hostname: string }> {
  const d = await db.query.zoneDdns.findFirst({ where: eq(t.zoneDdns.keyHash, sha256(key)) }), z = d && await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, d.zoneId) });
  if (!d || !z) throw new Error("없는 키예요."); ip = ip.trim().replace(/^::ffff:(?=\d+\.)/i, ""); if (!isIP(ip) || isPrivateIp(ip)) throw new Error("밖에서 보이는 IP가 아니에요.");
  if (d.lastIp === ip && d.lastAt && Date.now() - d.lastAt.getTime() < 3600_000) return { changed: false, ip, hostname: d.hostname };
  const cfId = cfz(z), type = isIP(ip) === 6 ? "AAAA" : "A", have = (await recordsOf(cfId, d.hostname)).filter((r) => r.type === type), same = have[0]?.content === ip;
  if (!have[0]) await cf("POST", `/zones/${cfId}/dns_records`, { type, name: d.hostname, content: ip, proxied: false, ttl: 60, comment: "Audest DDNS (자동)" }); else if (!same) await cf("PATCH", `/zones/${cfId}/dns_records/${have[0].id}`, { content: ip });
  await db.update(t.zoneDdns).set({ lastIp: ip, lastAt: new Date() }).where(eq(t.zoneDdns.id, d.id)); return { changed: !same, ip, hostname: d.hostname };
}

// ───── 예비 서버: 멈추면 다른 IP 로 넘긴다 ─────
async function rootA(z: ZoneRow) { const a = (await recordsOf(cfz(z), z.name)).filter((r) => r.type === "A"); if (a.length !== 1) throw new Error(`${z.name} 의 A 레코드가 하나일 때 쓸 수 있어요. 지금은 ${a.length}개예요.`); return a[0]!; }
export async function setFailover(zoneId: string, user: U, p: { on: boolean; backup: string }) {
  const z = await zoneAccess(zoneId, user, true), cur = z.extras.failover;
  if (!p.on) { if (cur?.active) await cf("PATCH", `/zones/${cfz(z)}/dns_records/${(await rootA(z)).id}`, { content: cur.primary }); await saveExtras(z, { failover: undefined }); return; }
  const backup = p.backup.trim(); if (isIP(backup) !== 4) throw new Error("예비 서버의 IPv4 주소를 넣어 주세요."); await assertPublicHost(backup);
  if (cur?.active) throw new Error("지금 예비 서버를 쓰고 있어요. 원래 서버로 돌아온 뒤에 바꿔 주세요.");
  const a = await rootA(z); if (a.content === backup) throw new Error("원래 서버와 다른 IP를 넣어 주세요."); await saveExtras(z, { failover: { primary: a.content, backup, active: false, count: 0 } });
}
/** 프록시를 거치지 않고 서버에 직접 물어본다 */
export async function askServer(ip: string, host: string, pathname = "/"): Promise<{ ok: boolean; status: number }> {
  await assertPublicHost(ip);
  const once = (tls: boolean) => new Promise<number>((done) => {
    const o = { host: ip, port: tls ? 443 : 80, path: pathname, method: "GET", headers: { host, "user-agent": "Audest-Monitor" }, timeout: 10_000, servername: host, rejectUnauthorized: false }, cb = (r: http.IncomingMessage) => { r.destroy(); done(r.statusCode ?? 0); };
    const r = tls ? https.request(o, cb) : http.request(o, cb); r.on("timeout", () => r.destroy()); r.on("error", () => done(0)); r.end();
  });
  const status = (await once(true)) || (await once(false)); return { ok: status > 0 && status < 500, status };
}
/** 상태 확인(5분마다) 때 함께 부른다. 두 번 연속 같은 결과일 때만 바꾼다. 바꿨으면 무엇으로 바꿨는지 */
export async function runFailover(z: ZoneRow, check = askServer): Promise<"backup" | "primary" | null> {
  const f = z.extras.failover; if (!f || !z.cfZoneId) return null;
  const up = (await check(f.primary, z.name, z.extras.monitor?.path).catch(() => ({ ok: false }))).ok, want = up === f.active; // 바꿔야 하는 상태인지
  const count = want ? f.count + 1 : 0; if (count < 2) { if (count !== f.count) await saveExtras(z, { failover: { ...f, count } }); return null; }
  const a = await rootA(z), to = f.active ? f.primary : f.backup;
  // 그 사이 손님이 레코드를 직접 바꿨으면 그 값을 원래 서버로 본다
  if (a.content !== (f.active ? f.backup : f.primary)) { await saveExtras(z, { failover: a.content === f.backup ? { ...f, active: true, count: 0 } : { ...f, primary: a.content, active: false, count: 0 } }); return null; }
  if (!f.active && !(await check(f.backup, z.name, z.extras.monitor?.path).catch(() => ({ ok: false }))).ok) return null; // 예비 서버도 멈췄으면 그대로 둔다
  await cf("PATCH", `/zones/${z.cfZoneId}/dns_records/${a.id}`, { content: to }); await saveExtras(z, { failover: { ...f, active: !f.active, count: 0 } }); return f.active ? "primary" : "backup";
}

// ───── 막은 요청 기록 (최근 하루) ─────
export type BlockEvent = { at: string; action: string; ip: string; country: string; host: string; path: string; method: string; source: string };
export async function blockEvents(zoneId: string, user: U): Promise<BlockEvent[]> {
  const z = await zoneAccess(zoneId, user), query = `query($zone: String!, $since: Time!, $until: Time!) { viewer { zones(filter: { zoneTag: $zone }) { firewallEventsAdaptive(limit: 100, filter: { datetime_geq: $since, datetime_leq: $until }, orderBy: [datetime_DESC]) { action clientIP clientCountryName clientRequestHTTPHost clientRequestPath clientRequestHTTPMethodName datetime source } } } }`;
  const now = Date.now(), r = await fetch("https://api.cloudflare.com/client/v4/graphql", { method: "POST", headers: { Authorization: `Bearer ${env("CF_API_TOKEN")}`, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables: { zone: cfz(z), since: new Date(now - 86_000_000).toISOString(), until: new Date(now).toISOString() } }), signal: AbortSignal.timeout(10_000) });
  type E = { action: string; clientIP: string; clientCountryName: string; clientRequestHTTPHost: string; clientRequestPath: string; clientRequestHTTPMethodName: string; datetime: string; source: string };
  const j = (await r.json()) as { data?: { viewer: { zones: { firewallEventsAdaptive: E[] }[] } } | null; errors?: { message: string }[] }; if (!j.data) { console.error("[zone events]", j.errors?.[0]?.message); throw new Error("기록을 불러오지 못했어요."); }
  return (j.data.viewer.zones[0]?.firewallEventsAdaptive ?? []).map((e) => ({ at: e.datetime, action: e.action, ip: e.clientIP, country: e.clientCountryName, host: e.clientRequestHTTPHost, path: e.clientRequestPath, method: e.clientRequestHTTPMethodName, source: e.source }));
}
