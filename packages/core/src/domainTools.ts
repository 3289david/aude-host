// 도메인 점검과 보호: DNS 백업 · 전파 확인 · 메일 점검 · 비슷한 도메인 · 이상 알림 · 사이트 검사.
// 손님의 사이트나 파일은 건드리지 않는다. 밖에서 보이는 것만 읽고, DNS 는 손님이 되돌리기를 누를 때만 바꾼다.
import { createHash } from "node:crypto";
import { Resolver } from "node:dns/promises";
import http from "node:http";
import tls from "node:tls";
import { db, t, eq, and, desc, inArray, notInArray } from "@aude/db";
import type { SnapRecord } from "@aude/db/schema";
import { cf } from "./cloudflare";
import { liveNameServers } from "./domainCare";
import { domainUrl } from "./env";
import { HOST_RE } from "./hostnames";
import { sendMail, escapeHtml, button } from "./mail";
import { assertPublicHost, assertPublicUrl } from "./netGuard";
import { once } from "./notices";
import { alwaysSold, tldOf } from "./registrar";
import { audit } from "./workspaces";
import { saveExtras, zoneAccess, type DnsRec, type ZoneRow } from "./zones";

type U = { id: string; role?: string };
const pub = new Resolver({ timeout: 3000, tries: 1 }); pub.setServers(["1.1.1.1", "8.8.8.8"]);

// ───── DNS 백업 ─────
const KEEP = 30, MAX = 500;
type Raw = DnsRec & { meta?: { read_only?: boolean; email_routing?: boolean } };
const clean = (r: Raw): SnapRecord => ({ type: r.type, name: r.name, content: r.content, ttl: r.ttl, ...(["A", "AAAA", "CNAME"].includes(r.type) ? { proxied: r.proxied } : {}), ...(r.priority !== undefined ? { priority: r.priority } : {}), ...(["SRV", "CAA"].includes(r.type) && r.data ? { data: r.data } : {}), ...(r.comment ? { comment: r.comment } : {}) });
/** 같은 레코드인지. 메모만 다른 것은 같은 것으로 본다 */
const keyOf = (r: SnapRecord) => [r.type, r.name.toLowerCase(), r.content, r.ttl, r.proxied ?? "", r.priority ?? ""].join("|");
async function recordsNow(z: ZoneRow): Promise<(SnapRecord & { id: string })[]> {
  if (!z.cfZoneId) throw new Error("이 도메인은 아직 준비 중이에요.");
  const all = await cf<Raw[]>("GET", `/zones/${z.cfZoneId}/dns_records?per_page=${MAX}`);
  // 다 읽지 못한 채로 되돌리면 읽지 못한 레코드가 어긋난다
  if (all.length >= MAX) throw new Error(`레코드가 ${MAX}개보다 많은 도메인은 백업할 수 없어요.`);
  return all.filter((r) => !r.meta?.read_only && !r.meta?.email_routing).map((r) => ({ id: r.id, ...clean(r) }));
}
/** 지금 모습을 남긴다. 마지막과 같거나, 방금(2분 안에) 남겼으면 새로 만들지 않는다 */
export async function snapshot(z: ZoneRow, force = false): Promise<void> {
  const last = await db.query.dnsSnapshots.findFirst({ where: eq(t.dnsSnapshots.zoneId, z.id), orderBy: desc(t.dnsSnapshots.createdAt) });
  if (!force && last && Date.now() - last.createdAt.getTime() < 120_000) return;
  const records = (await recordsNow(z)).map(({ id: _, ...r }) => r).sort((a, b) => keyOf(a).localeCompare(keyOf(b))), hash = createHash("sha256").update(records.map(keyOf).join("\n")).digest("hex");
  if (last?.hash === hash) return;
  await db.insert(t.dnsSnapshots).values({ zoneId: z.id, hash, records });
  const keep = await db.select({ id: t.dnsSnapshots.id }).from(t.dnsSnapshots).where(eq(t.dnsSnapshots.zoneId, z.id)).orderBy(desc(t.dnsSnapshots.createdAt)).limit(KEEP);
  await db.delete(t.dnsSnapshots).where(and(eq(t.dnsSnapshots.zoneId, z.id), notInArray(t.dnsSnapshots.id, keep.map((x) => x.id))));
}
export async function listSnapshots(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user), rows = await db.select().from(t.dnsSnapshots).where(eq(t.dnsSnapshots.zoneId, z.id)).orderBy(desc(t.dnsSnapshots.createdAt));
  return rows.map((r) => ({ id: r.id, count: r.records.length, createdAt: r.createdAt }));
}
export async function backupNow(zoneId: string, user: U) { await snapshot(await zoneAccess(zoneId, user, true), true); }
async function plan(z: ZoneRow, id: string) {
  const s = await db.query.dnsSnapshots.findFirst({ where: and(eq(t.dnsSnapshots.id, id), eq(t.dnsSnapshots.zoneId, z.id)) }); if (!s) throw new Error("백업을 찾을 수 없어요.");
  const now = await recordsNow(z), left = new Map<string, number>(); for (const r of s.records) left.set(keyOf(r), (left.get(keyOf(r)) ?? 0) + 1);
  const remove = now.filter((r) => { const k = keyOf(r), n = left.get(k) ?? 0; if (n) left.set(k, n - 1); return !n; });
  const add = s.records.filter((r) => { const k = keyOf(r), n = left.get(k) ?? 0; if (n) left.set(k, n - 1); return n > 0; });
  return { add, remove };
}
/** 되돌리면 무엇이 바뀌는지 */
export async function compareSnapshot(zoneId: string, user: U, id: string) { const p = await plan(await zoneAccess(zoneId, user), id), show = (r: SnapRecord) => ({ type: r.type, name: r.name, content: r.content, proxied: !!r.proxied }); return { add: p.add.map(show), remove: p.remove.map(show) }; }
/** 백업한 때로 되돌린다. 지우기와 넣기를 한 번에 보내서 중간에 멈추지 않는다 */
export async function restoreSnapshot(zoneId: string, user: U, id: string): Promise<{ added: number; removed: number }> {
  const z = await zoneAccess(zoneId, user, true), { add, remove } = await plan(z, id);
  if (!add.length && !remove.length) throw new Error("지금과 똑같아서 되돌릴 것이 없어요.");
  if (add.length + remove.length > 200) throw new Error("한 번에 200개까지 되돌릴 수 있어요. 고객지원에 알려 주세요.");
  await snapshot(z, true);
  await cf("POST", `/zones/${z.cfZoneId}/dns_records/batch`, { deletes: remove.map((r) => ({ id: r.id })), posts: add.map(({ content, data, ...r }) => ({ ...r, ...(data ? { data } : { content }) })) });
  if (z.workspaceId) await audit(z.workspaceId, user.id, "zone.dns_restore", { target: z.id, meta: { name: z.name, added: add.length, removed: remove.length } });
  return { added: add.length, removed: remove.length };
}

// ───── 전파 확인 ─────
const RESOLVERS: [string, string][] = [["KT", "168.126.63.1"], ["SK브로드밴드", "219.250.36.130"], ["LG유플러스", "164.124.101.2"], ["구글", "8.8.8.8"], ["1.1.1.1", "1.1.1.1"], ["Quad9", "9.9.9.9"], ["OpenDNS", "208.67.222.222"], ["AdGuard", "94.140.14.14"]];
export const SPREAD_TYPES = ["A", "AAAA", "CNAME", "MX", "TXT", "NS"] as const;
type SpreadType = (typeof SPREAD_TYPES)[number];
const none = (e: unknown) => ["ENOTFOUND", "ENODATA"].includes((e as { code?: string }).code ?? "");
async function askOne(server: string, name: string, type: SpreadType): Promise<string[] | null> {
  const r = new Resolver({ timeout: 3000, tries: 2 }); r.setServers([server]);
  try { const a = (await r.resolve(name, type)) as unknown[]; return a.map((x) => (Array.isArray(x) ? x.join("") : typeof x === "string" ? x : `${(x as { priority: number }).priority} ${(x as { exchange: string }).exchange}`)).sort(); }
  catch (e) { return none(e) ? [] : null; }
}
/** 통신사와 공개 DNS 여러 곳에 같은 이름을 물어본다. null 은 답을 받지 못한 곳 */
export async function spread(zoneId: string, user: U, raw: string, type: SpreadType) {
  const z = await zoneAccess(zoneId, user), n = raw.trim().toLowerCase().replace(/\.$/, ""), name = !n || n === "@" || n === z.name ? z.name : n.endsWith(`.${z.name}`) ? n : `${n}.${z.name}`;
  if (name.length > 253 || !/^[a-z0-9_*.-]+$/.test(name)) throw new Error("이름을 확인해 주세요.");
  const rows = await Promise.all(RESOLVERS.map(async ([label, ip]) => ({ label, values: await askOne(ip, name, type) })));
  return { name, type, rows, same: new Set(rows.filter((r) => r.values).map((r) => JSON.stringify(r.values))).size <= 1 };
}

// ───── 메일 점검 ─────
/** 읽은 레코드로 판단한다 (네트워크를 쓰지 않는다) */
export function mailRules(x: { mx: { exchange: string; ok: boolean }[]; spf: string[]; dmarc: string[]; dkim: string[] }): Check[] {
  const policy = /\bp\s*=\s*(none|quarantine|reject)/i.exec(x.dmarc[0] ?? "")?.[1]?.toLowerCase(), bad = x.mx.filter((m) => !m.ok).map((m) => m.exchange);
  return [
    { group: "메일", ok: x.mx.length > 0 && !bad.length, title: "메일을 받을 서버가 있어요", detail: x.mx.map((m) => m.exchange).join(", ").slice(0, 80) || undefined, fix: x.mx.length ? `메일 서버 주소를 찾을 수 없어요: ${bad.join(", ")}` : "MX 레코드가 없어서 메일을 받을 수 없어요. 메일을 쓰려면 메일 서비스를 연결해 주세요.", tab: "mail" },
    { group: "메일", ok: x.spf.length === 1 && !/\+all/i.test(x.spf[0]!), title: "보내는 서버를 정해 두었어요 (SPF)", fix: x.spf.length > 1 ? "SPF 레코드가 두 개 이상이라 모두 무시돼요. 하나로 합쳐 주세요." : x.spf.length ? "SPF 가 +all 로 끝나서 누구나 내 이름으로 보낼 수 있어요. ~all 이나 -all 로 바꿔 주세요." : "SPF 레코드가 없어서 보낸 메일이 스팸함에 갈 수 있어요.", tab: x.spf.length ? "dns" : "mail" },
    { group: "메일", ok: x.dkim.length > 0 || /^v=spf1 -all$/i.test(x.spf[0]?.trim() ?? ""), title: "메일에 서명해요 (DKIM)", detail: x.dkim.join(", ") || undefined, fix: "흔히 쓰는 이름에서 DKIM 서명을 찾지 못했어요. 메일 서비스의 관리 화면에서 켜 주세요.", tab: "mail" },
    { group: "메일", ok: x.dmarc.length === 1 && (policy === "quarantine" || policy === "reject"), title: "사칭 메일을 막아요 (DMARC)", detail: policy && `p=${policy}`, fix: x.dmarc.length > 1 ? "DMARC 레코드가 두 개 이상이에요. 하나만 남겨 주세요." : policy === "none" ? "사칭 메일을 지켜보기만 해요. 메일이 잘 가는 것을 확인한 뒤 p=quarantine 으로 바꿔 주세요." : "DMARC 레코드가 없어서 다른 사람이 내 이름으로 메일을 보낼 수 있어요.", tab: "dns" },
  ];
}
const SELECTORS = ["default", "google", "selector1", "selector2", "k1", "k2", "s1", "s2", "mail", "dkim", "zoho", "audest", "aude", "naver", "works"];
export async function checkMail(zoneId: string, user: U): Promise<{ checks: Check[] }> {
  const z = await zoneAccess(zoneId, user), txt = async (n: string) => (await pub.resolveTxt(n).catch((e) => { if (none(e)) return [] as string[][]; throw new Error("DNS에 물어보지 못했어요. 잠시 뒤에 다시 해 주세요."); })).map((x) => x.join(""));
  const own = await db.query.mailDomains.findFirst({ where: eq(t.mailDomains.zoneId, z.id) }), names = [...new Set([...(own ? [own.dkimSelector] : []), ...SELECTORS])];
  const [root, dmarc, mx, dkim] = await Promise.all([txt(z.name), txt(`_dmarc.${z.name}`), pub.resolveMx(z.name).catch(() => []),
    Promise.all(names.map(async (s) => (await pub.resolveTxt(`${s}._domainkey.${z.name}`).catch(() => [])).some((x) => /\bp=[A-Za-z0-9+/]/.test(x.join(""))) ? s : null))]);
  const servers = await Promise.all(mx.filter((m) => m.exchange).sort((a, b) => a.priority - b.priority).map(async (m) => ({ exchange: m.exchange, ok: (await pub.resolve4(m.exchange).catch(() => [])).length > 0 || (await pub.resolve6(m.exchange).catch(() => [])).length > 0 })));
  return { checks: mailRules({ mx: servers, spf: root.filter((x) => /^v=spf1\b/i.test(x)), dmarc: dmarc.filter((x) => /^v=dmarc1\b/i.test(x)), dkim: dkim.filter((x): x is string => !!x) }) };
}

// ───── 비슷한 도메인 ─────
const OTHER = ["com", "net", "org", "co", "kr", "co.kr", "io", "shop", "store", "xyz", "site", "online", "app", "dev", "me"];
const SWAP: [string, string][] = [["o", "0"], ["0", "o"], ["l", "1"], ["1", "l"], ["i", "1"], ["i", "l"], ["l", "i"], ["m", "rn"], ["rn", "m"], ["w", "vv"], ["e", "3"], ["s", "5"], ["a", "4"], ["g", "q"], ["u", "v"]];
/** 잘못 치기 쉽거나 눈으로 헷갈리는 이름 */
export function lookalikes(domain: string): string[] {
  const tld = tldOf(domain), l = domain.slice(0, -(tld.length + 1)), near = new Set<string>();
  for (const [a, b] of SWAP) for (let i = l.indexOf(a); i >= 0; i = l.indexOf(a, i + 1)) near.add(l.slice(0, i) + b + l.slice(i + a.length));
  for (let i = 0; i < l.length; i++) { if (l.length > 3) near.add(l.slice(0, i) + l.slice(i + 1)); near.add(l.slice(0, i) + l[i] + l.slice(i)); if (i && l[i] !== l[i - 1]) near.add(l.slice(0, i - 1) + l[i] + l[i - 1] + l.slice(i + 1)); }
  if (l.includes("-")) near.add(l.replaceAll("-", ""));
  return [...new Set([...OTHER.filter((x) => x !== tld).map((x) => `${l}.${x}`), ...[...near].slice(0, 60).map((x) => `${x}.${tld}`)])].filter((x) => x !== domain && HOST_RE.test(x) && !/(^|\.)-|-\./.test(x)).slice(0, 70);
}
export type Alike = { domain: string; site: boolean; mail: boolean };
/** 이미 등록된 것만 고른다. failed 는 답을 받지 못한 수 */
export async function findAlikes(domain: string): Promise<{ taken: Alike[]; free: string[]; failed: number }> {
  const all = lookalikes(domain), taken: Alike[] = [], free: string[] = []; let failed = 0;
  for (let i = 0; i < all.length; i += 15) await Promise.all(all.slice(i, i + 15).map(async (d) => {
    const ns = await pub.resolveNs(d).catch((e) => (none(e) ? ((e as { code: string }).code === "ENODATA" ? ["?"] : []) : null));
    if (!ns) { failed++; return; } if (!ns.length) { free.push(d); return; }
    const [a, mx] = await Promise.all([pub.resolve4(d).catch(() => []), pub.resolveMx(d).catch(() => [])]); taken.push({ domain: d, site: a.length > 0, mail: mx.some((m) => m.exchange) });
  }));
  const at = (d: string) => all.indexOf(d); return { taken: taken.sort((a, b) => at(a.domain) - at(b.domain)), free: free.sort((a, b) => at(a) - at(b)), failed };
}
export async function alikesOf(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user), r = await findAlikes(z.name);
  const mine = r.taken.length ? new Set((await db.select({ name: t.dnsZones.name }).from(t.dnsZones).where(and(eq(t.dnsZones.ownerId, z.ownerId), inArray(t.dnsZones.name, r.taken.map((x) => x.domain))))).map((x) => x.name)) : new Set<string>();
  return { taken: r.taken.filter((x) => !mine.has(x.domain)), free: r.free.filter(alwaysSold).slice(0, 8), failed: r.failed };
}

// ───── 이상 알림 ─────
/** 켤 때 지금 있는 비슷한 도메인을 적어 두고, 그 뒤에 새로 생긴 것만 알린다 */
export async function setWatch(zoneId: string, user: U, on: boolean) {
  const z = await zoneAccess(zoneId, user, true); if (!on) { await saveExtras(z, { watch: undefined }); return; }
  const now = new Date().toISOString(); await saveExtras(z, { watch: { seen: (await findAlikes(z.name)).taken.map((x) => x.domain), lookAt: now } });
}
const DAY = 86_400_000;
/** 워커: 하루에 한 번 네임서버와 인증서를, 일주일에 한 번 비슷한 도메인을 본다 */
export async function runDomainWatch(now = new Date(), mail = sendMail, look = findAlikes, live = liveNameServers) {
  const rows = (await db.select().from(t.dnsZones).where(eq(t.dnsZones.status, "ACTIVE"))).filter((z) => z.extras.watch && now.getTime() - Date.parse(z.extras.watch.at ?? "2000-01-01") > 20 * 3600_000).slice(0, 30);
  for (const z of rows) try {
    const w = z.extras.watch!, owner = await db.query.users.findFirst({ where: eq(t.users.id, z.ownerId) }); if (!owner || owner.deletedAt || owner.banned) continue;
    const tell = (title: string, html: string) => mail(owner.email, title, `${html}${button(domainUrl(`/domains/${z.id}?tab=check`), "도메인 보기")}`).catch((e) => console.error("[domain watch mail]", e instanceof Error ? e.message : e));
    const want = (z.extras.customNs ?? z.nameServers).map((x) => x.toLowerCase()), ns = await live(z.name);
    if (ns.length && want.length && !want.every((x) => ns.includes(x)) && (await once(`watch-ns:${z.id}:${ns.join()}`))) await tell(`네임서버가 바뀌었어요: ${z.name}`, `<p>${escapeHtml(z.name)} 의 네임서버가 <b>${escapeHtml(ns.join(", "))}</b> (으)로 바뀌었어요. 직접 바꾼 것이 아니면 도메인을 산 곳의 비밀번호를 바꾸고 네임서버를 되돌려 주세요.</p>`);
    const ip = (await assertPublicHost(z.name).catch(() => [] as string[])).find((x) => !x.includes(":")), cert = ip ? await certOf(ip, z.name) : null;
    if (cert?.days !== null && cert && cert.days <= 14 && (await once(`watch-cert:${z.id}:${new Date(now.getTime() + cert.days * DAY).toISOString().slice(0, 7)}`))) await tell(cert.days < 0 ? `인증서가 끝났어요: ${z.name}` : `인증서가 곧 끝나요: ${z.name}`, `<p>${escapeHtml(z.name)} 의 보안 인증서가 ${cert.days < 0 ? "끝나서 방문자에게 경고가 보여요" : `${cert.days}일 뒤에 끝나요`}. 서버에서 인증서를 새로 받거나, DNS에서 프록시를 켜 주세요.</p>`);
    let { seen, lookAt } = w;
    if (now.getTime() - Date.parse(lookAt ?? "2000-01-01") > 7 * DAY) {
      const fresh = (await look(z.name)).taken.filter((x) => !seen.includes(x.domain)); lookAt = now.toISOString(); seen = [...seen, ...fresh.map((x) => x.domain)].slice(-300);
      if (fresh.length) await tell(`비슷한 도메인이 새로 생겼어요: ${z.name}`, `<p>내 이름과 비슷한 도메인이 새로 등록됐어요. 사칭 사이트인지 확인해 보세요.</p><ul>${fresh.map((x) => `<li><b>${escapeHtml(x.domain)}</b>${x.site ? " · 사이트 있음" : ""}${x.mail ? " · 메일 사용" : ""}</li>`).join("")}</ul>`);
    }
    // 그 사이 손님이 껐으면 다시 켜지 않는다
    const cur = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, z.id) }); if (cur?.extras.watch) await saveExtras(z, { watch: { seen, lookAt, at: now.toISOString() } });
  } catch (e) { console.error("[domain watch]", z.name, e instanceof Error ? e.message : e); }
}
/** 워커: 하루에 한 번 모든 도메인의 DNS 를 남긴다 (바뀐 것이 없으면 만들지 않는다) */
export async function runSnapshots() { for (const z of await db.select().from(t.dnsZones).where(eq(t.dnsZones.status, "ACTIVE"))) if (z.cfZoneId && (z.purchased || z.verifiedAt)) await snapshot(z, true).catch((e) => console.error("[dns snapshot]", z.name, e instanceof Error ? e.message : e)); }

// ───── 사이트 검사 ─────
export type Check = { group: "보안" | "속도" | "검색과 공유" | "메일"; ok: boolean; title: string; detail?: string; fix: string; /** 고치러 갈 탭 */ tab?: string };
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
