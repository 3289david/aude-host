// Audefend 엣지: 손님이 들어오는 길을 게이트웨이로 모으고, 게이트웨이가 죽으면 DNS 에서 뺀다.
//
//   엣지 호스트 (SHIELD_EDGE_HOST, 기본 DEFAULT_CONNECT_HOST = join.audest.kr)
//     A 레코드 = 지금 살아 있는 게이트웨이들의 공인 IP (TTL 60초). worker 가 1분마다 맞춘다.
//   게임 · 봇 · DB 서브도메인 (play.krl.kr 등)
//     CNAME → 엣지 호스트 (+ 마크는 SRV 의 대상도 엣지 호스트). 게이트웨이가 바뀌어도 고칠 것이 없다.
//   웹 서브도메인
//     CNAME(프록시) → <CF_TUNNEL_ID>.cfargotunnel.com : Cloudflare → Tunnel → 웹 Shield. 집 IP 는 어디에도 없다.
//   웹 자동 차단 → Cloudflare IP 접근 규칙 (집 서버까지 오기 전에 Cloudflare 가 막음)
//   마인크래프트(Paper 계열) → paper-global.yml 의 proxy-protocol 을 켜서 게이트웨이 mc-shield 가 진짜 IP 를 넘긴다
import { db, t, eq, and, inArray, gt, or, isNull } from "@aude/db";
import { cf, zoneFor, subdomainBases } from "./cloudflare";
import { gatewaysActive, onlineGatewayIps } from "./shield";
import { pteroClient } from "./pterodactyl";
import { systemLog } from "./activity";
import type { ServerRow } from "./serverOps";

const cfReady = () => !!process.env.CF_API_TOKEN;
export const edgeHost = () => (process.env.SHIELD_EDGE_HOST || process.env.DEFAULT_CONNECT_HOST || "join.audest.kr").trim().toLowerCase();
/** 엣지 이름의 상위 도메인 (join.audest.kr → audest.kr) */
const edgeBase = () => edgeHost().split(".").slice(1).join(".") || edgeHost();
/** 손님에게 보여주는 접속 주소: 용도마다 따로 (모두 엣지를 가리키는 CNAME) */
export const sshHost = () => (process.env.SSH_PUBLIC_HOST || `ssh.${edgeBase()}`).trim().toLowerCase();
export const sftpHost = () => (process.env.SFTP_PUBLIC_HOST || `sftp.${edgeBase()}`).trim().toLowerCase();
/** 서버 종류별 접속 주소 (게이트웨이가 있을 때). 모두 엣지를 가리키는 CNAME. 환경변수로 이름을 바꿀 수 있다 */
const PURPOSE: Record<string, [string, string]> = {
  MINECRAFT: ["PLAY_PUBLIC_HOST", "play"], GAME: ["GAME_PUBLIC_HOST", "game"], VOICE: ["VOICE_PUBLIC_HOST", "voice"],
  DATABASE: ["DB_PUBLIC_HOST", "db"], LAVALINK: ["LAVALINK_PUBLIC_HOST", "lavalink"],
  DISCORD_BOT: ["BOT_PUBLIC_HOST", "bot"], TELEGRAM_BOT: ["BOT_PUBLIC_HOST", "bot"], GENERAL: ["SRV_PUBLIC_HOST", "srv"],
};
export function purposeHost(category: string): string {
  const p = PURPOSE[category];
  if (!p) return edgeHost();
  return (process.env[p[0]] || `${p[1]}.${edgeBase()}`).trim().toLowerCase();
}
/** 엣지를 가리키는 손님용 이름 전부 (ssh · sftp · play · db …) */
export const publicHosts = () => [...new Set([sshHost(), sftpHost(), ...Object.keys(PURPOSE).map(purposeHost)])];
export const tunnelTarget = () => (process.env.CF_TUNNEL_ID ? `${process.env.CF_TUNNEL_ID}.cfargotunnel.com` : null);

// ───────── 엣지 호스트 DNS ─────────
const zoneCache = new Map<string, string>();
/** 이름이 들어 있는 Cloudflare 존. CF_EDGE_ZONE_ID > 서브도메인 존 설정 > 이름으로 찾기 */
export async function zoneOfName(name: string): Promise<string> {
  if (name === edgeHost() && process.env.CF_EDGE_ZONE_ID) return process.env.CF_EDGE_ZONE_ID;
  const base = subdomainBases().find((b) => name === b || name.endsWith(`.${b}`));
  if (base) return zoneFor(base);
  const labels = name.split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    const apex = labels.slice(i).join(".");
    const hit = zoneCache.get(apex);
    if (hit) return hit;
    const z = await cf<{ id: string }[]>("GET", `/zones?name=${encodeURIComponent(apex)}`).catch(() => []);
    if (z[0]) { zoneCache.set(apex, z[0].id); return z[0].id; }
  }
  throw new Error(`${name} 의 Cloudflare 존을 찾지 못했어요. CF_EDGE_ZONE_ID 를 넣어 주세요.`);
}

type Rec = { id: string; type: string; name: string; content: string; proxied?: boolean };

/** 엣지 호스트 A 레코드 = 살아 있는 게이트웨이들. 하나도 안 살아 있으면 손대지 않는다 (지우면 전부 끊김) */
export async function syncEdgeDns(): Promise<{ host: string; ips: string[]; changed: number } | null> {
  if (!cfReady() || !(await gatewaysActive())) return null;
  const host = edgeHost();
  const ips = [...new Set(await onlineGatewayIps())].filter((x) => /^\d+\.\d+\.\d+\.\d+$/.test(x));
  if (!ips.length) {
    await systemLog("error", "shield", "살아 있는 게이트웨이가 없어요. 엣지 DNS 는 그대로 둬요.", { host });
    return { host, ips, changed: 0 };
  }
  const z = await zoneOfName(host);
  const cur = await cf<Rec[]>("GET", `/zones/${z}/dns_records?name=${encodeURIComponent(host)}&per_page=100`);
  let changed = 0;
  for (const r of cur) {
    // 엣지 이름에 다른 종류(CNAME 등)가 있으면 A 를 만들 수 없으니 지운다
    if (r.type !== "A" || !ips.includes(r.content)) { await cf("DELETE", `/zones/${z}/dns_records/${r.id}`); changed++; }
  }
  for (const ip of ips) {
    if (cur.some((r) => r.type === "A" && r.content === ip)) continue;
    await cf("POST", `/zones/${z}/dns_records`, { type: "A", name: host, content: ip, proxied: false, ttl: 60, comment: "Audefend 게이트웨이 (자동)" });
    changed++;
  }
  // 게이트웨이가 바뀌었으면 IPv4 · IPv6 를 같이 쓰는 서버 이름(A 를 직접 적어 둔 것)도 맞춘다
  if (changed) await (await import("./domains")).resyncDualNames().catch((e) => systemLog("warn", "shield", "IPv4 · IPv6 이름 맞추기 실패", { error: String(e) }));
  // ssh · sftp · play · db … 손님용 이름 → 엣지 (CNAME, 프록시 끔)
  for (const name of publicHosts()) {
    if (name === host) continue;
    const nz = await zoneOfName(name).catch(() => null);
    if (!nz) continue;
    const have = await cf<Rec[]>("GET", `/zones/${nz}/dns_records?name=${encodeURIComponent(name)}&per_page=100`);
    if (have.length === 1 && have[0]!.type === "CNAME" && have[0]!.content.toLowerCase() === host && !have[0]!.proxied) continue;
    for (const r of have) await cf("DELETE", `/zones/${nz}/dns_records/${r.id}`);
    await cf("POST", `/zones/${nz}/dns_records`, { type: "CNAME", name, content: host, proxied: false, ttl: 300, comment: "Audefend 접속 주소 (자동)" });
    changed++;
  }
  if (changed) await systemLog("info", "shield", `엣지 DNS 를 맞췄어요: ${host} → ${ips.join(", ")}`);
  return { host, ips, changed };
}

// ───────── 예전 레코드를 엣지 · 터널로 옮기기 ─────────
/** 서브도메인의 첫 레코드가 지금 원하는 모양인지 보고, 아니면 다시 만든다 (한 번에 limit 개). dry 면 세기만 */
export async function migrateSubdomains(limit = 50, dry = false): Promise<number> {
  if (!cfReady()) return 0;
  const { desiredFirstRecord, reissueSubdomain } = await import("./domains");
  const rows = await db.select({ d: t.domains, s: t.servers }).from(t.domains)
    .innerJoin(t.servers, eq(t.servers.id, t.domains.serverId))
    .where(and(eq(t.domains.type, "SUBDOMAIN"), inArray(t.servers.status, ["ACTIVE", "SUSPENDED"]))).limit(500);
  let done = 0;
  for (const { d, s } of rows) {
    if (done >= limit) break;
    const want = await desiredFirstRecord(s).catch(() => null);
    const first = d.cfRecordIds[0];
    if (!want || !first) continue;
    const [z, rid] = first.includes("/") ? first.split("/") : [zoneFor(), first];
    const rec = await cf<Rec>("GET", `/zones/${z}/dns_records/${rid}`).catch(() => null);
    if (rec && rec.type === want.type && rec.content.toLowerCase() === want.content.toLowerCase() && !!rec.proxied === want.proxied) continue;
    if (dry) { done++; continue; }
    try { await reissueSubdomain(d.id); done++; }
    catch (e) { await systemLog("warn", "shield", `${d.hostname} 주소를 옮기지 못했어요`, { error: String(e) }); }
  }
  return done;
}

// ───────── 웹 자동 차단 → Cloudflare IP 접근 규칙 ─────────
const NOTE = "aude-shield:";
type Access = { id: string; notes: string; configuration: { target: string; value: string } };

/** 웹(CLOUDFLARE 방식) 서버에 걸린 자동 차단을 Cloudflare 에서도 막는다. 풀린 것은 지운다 */
export async function syncCloudflareBans(): Promise<{ added: number; removed: number }> {
  if (!cfReady()) return { added: 0, removed: 0 };
  const now = new Date();
  const rules = await db.select({ r: t.shieldIpRules }).from(t.shieldIpRules)
    .innerJoin(t.shieldPolicies, eq(t.shieldPolicies.serverId, t.shieldIpRules.serverId))
    .where(and(eq(t.shieldPolicies.mode, "CLOUDFLARE"), eq(t.shieldIpRules.action, "block"), eq(t.shieldIpRules.source, "auto"), or(isNull(t.shieldIpRules.expiresAt), gt(t.shieldIpRules.expiresAt, now))))
    .limit(500);
  const want = new Set(rules.map((x) => x.r.cidr).filter((ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip)));
  let added = 0, removed = 0;
  const zones = [...new Set([...subdomainBases().map((b) => zoneFor(b)), ...(process.env.CF_ZONE_ID ? [process.env.CF_ZONE_ID] : [])])];
  for (const z of zones) {
    const cur = (await cf<Access[]>("GET", `/zones/${z}/firewall/access_rules/rules?per_page=1000&configuration.target=ip`).catch(() => [])).filter((a) => a.notes?.startsWith(NOTE));
    for (const a of cur) if (!want.has(a.configuration.value)) { await cf("DELETE", `/zones/${z}/firewall/access_rules/rules/${a.id}`).catch(() => undefined); removed++; }
    for (const ip of want) {
      if (cur.some((a) => a.configuration.value === ip)) continue;
      await cf("POST", `/zones/${z}/firewall/access_rules/rules`, { mode: "block", configuration: { target: "ip", value: ip }, notes: `${NOTE} 웹 요청 폭주 자동 차단` }).catch(() => undefined);
      added++;
    }
  }
  return { added, removed };
}

// ───────── 마인크래프트: 진짜 접속자 IP (PROXY protocol) ─────────
const PROXY_LOADERS = new Set(["paper", "purpur", "folia"]);
const PAPER_GLOBAL = "config/paper-global.yml";

/** PROXY protocol 을 쓸 수 있는 마크 서버인가 (Paper 계열만 지원) */
export async function proxyCapable(s: ServerRow) {
  if (s.category !== "MINECRAFT" || s.backend !== "PTERODACTYL" || !s.pteroIdentifier) return false;
  let loader = (s.mcLoader ?? "").toLowerCase();
  if (!loader && s.eggId) loader = ((await db.query.eggs.findFirst({ where: eq(t.eggs.id, s.eggId) }))?.variant ?? "").toLowerCase();
  return PROXY_LOADERS.has(loader);
}

/**
 * paper-global.yml 의 proxies.proxy-protocol 을 want 로 맞추고, 결과를 서버 기능 표시에 적는다.
 * 서버가 꺼져 있거나 곧 켜질 때만 부른다 (켜진 채로 바꾸면 다음 시작까지 게이트웨이와 어긋남).
 */
export async function setProxyProtocol(s: ServerRow, want: boolean): Promise<boolean> {
  if (!(await proxyCapable(s))) return false;
  const file = await pteroClient.readFile(s.pteroIdentifier!, PAPER_GLOBAL).catch(() => null);
  if (file === null) return false; // 아직 한 번도 안 켜져서 파일이 없음 → 첫 시작 뒤 다시
  const re = /^(\s*)proxy-protocol:\s*(true|false)\s*$/m;
  if (!re.test(file)) return false;
  const next = file.replace(re, `$1proxy-protocol: ${want}`);
  if (next !== file) await pteroClient.writeFile(s.pteroIdentifier!, PAPER_GLOBAL, next);
  const fresh = await db.query.servers.findFirst({ where: eq(t.servers.id, s.id), columns: { features: true } });
  await db.update(t.servers).set({ features: { ...(fresh?.features ?? {}), proxyProtocol: want } }).where(eq(t.servers.id, s.id));
  return true;
}

/** 켜기 · 다시 켜기 직전: 게이트웨이가 있으면 켜고, 없으면 끈다 */
export async function prepareStart(s: ServerRow) {
  if (!(await proxyCapable(s))) return;
  const want = await gatewaysActive();
  if ((s.features?.proxyProtocol === true) === want) return;
  await setProxyProtocol(s, want);
}

// ───────── 터널 없이 포트포워딩으로 직접 받을 때 ─────────
/** WEB_DIRECT=1: 웹은 공유기 포트포워딩(80 · 443)으로 이 서버가 바로 받는다 */
export const webDirect = () => process.env.WEB_DIRECT === "1" && !process.env.CF_TUNNEL_ID;
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
/** 이 서버의 공인 IP. SERVER_IP 로 정하거나, 비우면 밖에서 보이는 IP 를 알아낸다 (집 인터넷은 IP 가 바뀐다) */
export async function serverPublicIp(): Promise<string | null> {
  if (process.env.SERVER_IP) return IPV4.test(process.env.SERVER_IP) ? process.env.SERVER_IP : null;
  const text = await fetch("https://1.1.1.1/cdn-cgi/trace", { signal: AbortSignal.timeout(5000) }).then((r) => r.text()).catch(() => "");
  const ip = /^ip=(.+)$/m.exec(text)?.[1]?.trim() ?? "";
  return IPV4.test(ip) ? ip : null;
}
/** 대표 주소(audest.kr)의 A 레코드를 서버 IP 로 맞추고, 나머지 웹 주소가 없으면 대표 주소를 따라가게 넣는다. 이미 있는 하위 주소는 바꾸지 않는다 */
export async function syncWebDns(): Promise<{ ip: string; changed: string[] } | null> {
  if (!webDirect() || !cfReady()) return null;
  const { mainHosts } = await import("./cloudflareShield");
  const apex = (() => { try { return new URL(process.env.MARKETING_URL ?? "").hostname.toLowerCase(); } catch { return ""; } })();
  const ip = await serverPublicIp();
  if (!apex.includes(".") || !ip) return null;
  const z = await zoneOfName(apex), changed: string[] = [];
  const get = (name: string) => cf<Rec[]>("GET", `/zones/${z}/dns_records?name=${encodeURIComponent(name)}&per_page=100`);
  const web = (await get(apex)).filter((r) => ["A", "CNAME"].includes(r.type));
  if (web.length !== 1 || web[0]!.type !== "A" || web[0]!.content !== ip) {
    if (web.length === 1 && web[0]!.type === "A") await cf("PATCH", `/zones/${z}/dns_records/${web[0]!.id}`, { content: ip });
    else { for (const r of web) await cf("DELETE", `/zones/${z}/dns_records/${r.id}`); await cf("POST", `/zones/${z}/dns_records`, { type: "A", name: apex, content: ip, proxied: true, ttl: 1, comment: "Audest web (자동)" }); }
    changed.push(apex);
  }
  for (const { hostname } of mainHosts()) {
    if (hostname === apex || !hostname.endsWith(`.${apex}`)) continue;
    if ((await get(hostname)).some((r) => ["A", "AAAA", "CNAME"].includes(r.type))) continue;
    await cf("POST", `/zones/${z}/dns_records`, { type: "CNAME", name: hostname, content: apex, proxied: true, ttl: 1, comment: "Audest web (자동)" }); changed.push(hostname);
  }
  const wild = `*.${(await import("./domainVerify")).nsBase()}`;
  if (wild.endsWith(`.${apex}`) && !(await get(wild)).length) {
    const { resolve4 } = await import("node:dns/promises"), ns = (await cf<{ name_servers: string[] }>("GET", `/zones/${z}`)).name_servers;
    for (const n of ns.slice(0, 2)) for (const ip4 of (await resolve4(n).catch(() => [] as string[])).slice(0, 1)) { await cf("POST", `/zones/${z}/dns_records`, { type: "A", name: wild, content: ip4, proxied: false, ttl: 3600, comment: "도메인 소유 확인 (자동)" }); changed.push(wild); }
  }
  if (changed.length) await systemLog("info", "shield", `웹 주소를 서버 IP 에 맞췄어요: ${changed.join(", ")}`);
  return { ip, changed };
}
