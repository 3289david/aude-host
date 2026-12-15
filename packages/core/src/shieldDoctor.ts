// Audefend 점검: 방어가 "실제로" 작동하는지 하나씩 확인하고, 고칠 방법을 알려 준다.
// 관리자 › Audefend › 점검. 공개 DNS(1.1.1.1 · 8.8.8.8)로 실제 주소를 조회해서, 집 IP 가 드러난 곳을 찾는다.
import { Resolver } from "node:dns/promises";
import { db, t, eq, and } from "@aude/db";
import { cf } from "./cloudflare";
import { gateways, gatewayOnline, gatewaysActive } from "./shield";
import { edgeHost, publicHosts, tunnelTarget, webDirect, serverPublicIp, zoneOfName, migrateSubdomains, proxyCapable } from "./shieldEdge";
import { mainHosts, cloudflareStatus } from "./cloudflareShield";
import { pteroClient } from "./pterodactyl";

export type Check = { id: string; title: string; status: "ok" | "warn" | "fail" | "skip"; detail: string; fix?: string; action?: "edge" | "tunnelDns" | "baseline" | "migrate" };

const pub = new Resolver();
pub.setServers(["1.1.1.1", "8.8.8.8"]);
const a4 = (h: string) => pub.resolve4(h).catch(() => [] as string[]);
const hostOf = (u?: string) => { try { return u ? new URL(u).hostname.toLowerCase() : ""; } catch { return ""; } };

/** 집 서버의 공인 IP 들 (드러나면 안 되는 것) */
async function homeIps(): Promise<string[]> {
  const env = (process.env.SHIELD_HOME_IP ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const nodes = await db.select({ ip: t.nodes.publicIp }).from(t.nodes).catch(() => [] as { ip: string | null }[]);
  const gws = new Set((await gateways()).map((g) => g.publicIp));
  return [...new Set([...env, ...nodes.map((n) => n.ip ?? "")])].filter((x) => /^\d+\.\d+\.\d+\.\d+$/.test(x) && !gws.has(x));
}

async function safe(c: () => Promise<Check>, id: string, title: string): Promise<Check> {
  try { return await c(); } catch (e) { return { id, title, status: "fail", detail: e instanceof Error ? e.message : String(e) }; }
}

export async function runDoctor(): Promise<Check[]> {
  const cfOn = !!process.env.CF_API_TOKEN;
  const gws = await gateways();
  const online = gws.filter(gatewayOnline);
  const active = gws.length > 0;
  const checks: Promise<Check>[] = [];

  // 1) Cloudflare API
  checks.push(safe(async () => {
    if (!cfOn) return { id: "cf", title: "Cloudflare API", status: "fail", detail: "CF_API_TOKEN 이 없어요.", fix: ".env 에 CF_API_TOKEN (Zone:DNS 편집, Zone 설정, Account:Tunnel 편집 권한)을 넣어 주세요." };
    const v = await cf<{ status: string }>("GET", process.env.CF_API_TOKEN!.startsWith("cfat_") ? `/accounts/${process.env.CF_ACCOUNT_ID}/tokens/verify` : "/user/tokens/verify");
    return { id: "cf", title: "Cloudflare API", status: v.status === "active" ? "ok" : "fail", detail: `토큰 상태: ${v.status}` };
  }, "cf", "Cloudflare API"));

  // 2) 게이트웨이
  checks.push(safe(async () => {
    if (!active) return { id: "gw", title: "게이트웨이", status: "fail", detail: "켜 둔 게이트웨이가 없어요. 게임 · 봇 · DB 는 지금 집 IP 로 바로 들어와요.", fix: "VPS 2대에 deploy/shield/gateway-setup.sh 를 실행하고 여기서 게이트웨이를 추가하세요." };
    const down = gws.filter((g) => !gatewayOnline(g)).map((g) => g.name);
    if (!online.length) return { id: "gw", title: "게이트웨이", status: "fail", detail: `모두 꺼져 있어요 (${down.join(", ")}).`, fix: "게이트웨이에서 journalctl -u aude-shield -f 로 원인을 보세요." };
    if (down.length) return { id: "gw", title: "게이트웨이", status: "warn", detail: `${online.length}/${gws.length} 대만 살아 있어요. 꺼진 것: ${down.join(", ")} (엣지 DNS 에서는 자동으로 빠짐)` };
    if (gws.length < 2) return { id: "gw", title: "게이트웨이", status: "warn", detail: "1대뿐이에요. 이 한 대가 죽으면 게임 접속이 모두 끊겨요.", fix: "두 번째 게이트웨이를 추가하세요." };
    return { id: "gw", title: "게이트웨이", status: "ok", detail: `${gws.length}대 모두 살아 있어요.` };
  }, "gw", "게이트웨이"));

  // 3) 게이트웨이 ↔ 집 서버 터널
  checks.push(safe(async () => {
    if (!online.length) return { id: "wg", title: "집 서버 터널 (WireGuard)", status: "skip", detail: "살아 있는 게이트웨이가 없어요." };
    const bad = online.filter((g) => { const a = (g.stats as { wgAgeSec?: number | null } | null)?.wgAgeSec; return a === null || a === undefined || a > 180; });
    if (bad.length) return { id: "wg", title: "집 서버 터널 (WireGuard)", status: "fail", detail: `${bad.map((g) => g.name).join(", ")}: 집 서버와 3분 넘게 연결이 없어요. 손님이 들어와도 집까지 못 가요.`, fix: "집 서버에서 wg show 로 확인하고, origin-setup.sh 를 같은 번호로 다시 실행하세요 (공개키가 맞는지)." };
    return { id: "wg", title: "집 서버 터널 (WireGuard)", status: "ok", detail: "모든 게이트웨이가 집 서버와 연결돼 있어요." };
  }, "wg", "집 서버 터널"));

  // 4) 엣지 DNS = 살아 있는 게이트웨이
  checks.push(safe(async () => {
    if (!active) return { id: "edge", title: "엣지 주소", status: "skip", detail: "게이트웨이가 없어요." };
    if (!online.length) return { id: "edge", title: "엣지 주소", status: "fail", detail: "살아 있는 게이트웨이가 없어서 엣지 주소로 들어올 곳이 없어요." };
    const host = edgeHost();
    const got = (await a4(host)).sort(), want = online.map((g) => g.publicIp).sort();
    const same = got.length === want.length && got.every((x, i) => x === want[i]);
    if (same) return { id: "edge", title: "엣지 주소", status: "ok", detail: `${host} → ${got.join(", ")}` };
    return { id: "edge", title: "엣지 주소", status: "fail", detail: `${host} 가 ${got.join(", ") || "아무 데도 안"} 가리켜요. 살아 있는 게이트웨이: ${want.join(", ") || "없음"}`, fix: "아래 버튼으로 맞추세요. (바꾼 뒤 1분 정도 걸려요)", action: "edge" };
  }, "edge", "엣지 주소"));

  // 5) 집 IP 가 드러난 주소
  checks.push(safe(async () => {
    const home = await homeIps();
    if (!home.length) return { id: "leak", title: "집 IP 숨김", status: "warn", detail: "집 서버 IP 를 몰라서 확인할 수 없어요.", fix: ".env 에 SHIELD_HOME_IP=집 공인 IP 를 넣어 주세요." };
    const names = new Set<string>([...mainHosts().map((m) => m.hostname), edgeHost(), ...publicHosts(), hostOf(process.env.PTERO_URL), process.env.SSH_GATEWAY_HOST ?? "", process.env.MAIL_HOSTNAME ?? ""].filter(Boolean));
    const subs = await db.select({ h: t.domains.hostname }).from(t.domains).limit(40);
    for (const s of subs) names.add(s.h);
    const leaks: string[] = [];
    await Promise.all([...names].map(async (n) => { const ips = await a4(n); if (ips.some((ip) => home.includes(ip))) leaks.push(n); }));
    if (!leaks.length) return { id: "leak", title: "집 IP 숨김", status: "ok", detail: `${names.size}개 주소 중 집 IP 를 가리키는 곳이 없어요.` };
    const mailOnly = leaks.every((l) => l === process.env.MAIL_HOSTNAME);
    return {
      id: "leak", title: "집 IP 숨김", status: mailOnly ? "warn" : "fail",
      detail: `집 IP 가 보이는 주소: ${leaks.sort().join(", ")}`,
      fix: mailOnly ? "메일 주소만 남았어요. origin-setup.sh 를 MAIL=1 로 실행해 메일을 게이트웨이로 내보내고, mail 의 A 레코드를 게이트웨이 IP 로 바꾸세요." : "웹 주소는 아래 버튼으로 Tunnel 로 옮기고, 게임 주소는 '예전 주소 옮기기'를 누르세요. 그 밖의 이름은 Cloudflare 에서 직접 지우거나 바꾸세요.",
      action: mailOnly ? undefined : "tunnelDns",
    };
  }, "leak", "집 IP 숨김"));

  // 6) Tunnel
  checks.push(safe(async () => {
    if (webDirect()) {
      const ip = await serverPublicIp();
      return ip ? { id: "tunnel", title: "웹 접속 방식", status: "ok", detail: "포트포워딩으로 이 서버가 직접 받아요. IP 가 바뀌면 DNS 도 자동으로 바뀌어요." }
        : { id: "tunnel", title: "웹 접속 방식", status: "fail", detail: "이 서버의 공인 IP 를 알아내지 못했어요.", fix: ".env 에 SERVER_IP 를 넣어 주세요." };
    }
    const acc = process.env.CF_ACCOUNT_ID, id = process.env.CF_TUNNEL_ID;
    if (!acc || !id) return { id: "tunnel", title: "Cloudflare Tunnel", status: "fail", detail: "CF_ACCOUNT_ID · CF_TUNNEL_ID 가 없어요. 웹 주소가 집 IP 로 바로 가요.", fix: "집 서버에 cloudflared 를 설치하고 Tunnel 을 만든 뒤 두 값을 넣어 주세요 (deploy/DNS.md)." };
    const tun = await cf<{ status: string; connections?: unknown[] }>("GET", `/accounts/${acc}/cfd_tunnel/${id}`);
    const ok = tun.status === "healthy";
    return { id: "tunnel", title: "Cloudflare Tunnel", status: ok ? "ok" : "fail", detail: `상태: ${tun.status} · 연결 ${tun.connections?.length ?? 0}개`, fix: ok ? undefined : "집 서버에서 systemctl status cloudflared 를 확인하세요." };
  }, "tunnel", "Cloudflare Tunnel"));

  // 7) 웹 Shield
  checks.push(safe(async () => {
    const webs = (await db.select().from(t.shieldGateways).where(and(eq(t.shieldGateways.enabled, true), eq(t.shieldGateways.role, "web"))));
    const [apps] = await db.select({ n: t.shieldPolicies.serverId }).from(t.shieldPolicies).where(eq(t.shieldPolicies.mode, "CLOUDFLARE")).limit(1);
    if (!webs.length) return { id: "web", title: "웹 Shield", status: apps ? "fail" : "warn", detail: "웹 Shield 가 없어요. 고객 앱의 IP · 나라 차단과 요청 제한이 작동하지 않아요.", fix: "게이트웨이 추가에서 역할을 '웹 Shield' 로 만들고 집 서버에 에이전트를 설치하세요." };
    const up = webs.filter(gatewayOnline);
    return { id: "web", title: "웹 Shield", status: up.length ? "ok" : "fail", detail: up.length ? "작동 중이에요." : "꺼져 있어요.", fix: up.length ? undefined : "집 서버에서 journalctl -u aude-shield -f 를 보세요." };
  }, "web", "웹 Shield"));

  // 8) 예전 주소
  checks.push(safe(async () => {
    if (!cfOn) return { id: "migrate", title: "예전 주소 옮기기", status: "skip", detail: "Cloudflare API 가 없어요." };
    const n = await migrateSubdomains(30, true);
    return n ? { id: "migrate", title: "예전 주소 옮기기", status: "warn", detail: `아직 옮기지 않은 주소가 ${n}개 있어요 (10분마다 자동으로 옮겨요).`, action: "migrate" }
      : { id: "migrate", title: "예전 주소 옮기기", status: "ok", detail: "모든 주소가 지금 방식이에요." };
  }, "migrate", "예전 주소 옮기기"));

  // 9) 마크 진짜 IP (PROXY protocol)
  checks.push(safe(async () => {
    if (!active) return { id: "proxy", title: "마크 진짜 접속자 IP", status: "skip", detail: "게이트웨이가 없어요." };
    const list = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), eq(t.servers.category, "MINECRAFT"), eq(t.servers.backend, "PTERODACTYL")));
    const want = await gatewaysActive();
    const off: string[] = [];
    for (const s of list) if ((s.features?.proxyProtocol === true) !== want && (await proxyCapable(s))) off.push(s.name);
    return off.length ? { id: "proxy", title: "마크 진짜 접속자 IP", status: "warn", detail: `다시 켜야 적용되는 서버 ${off.length}개: ${off.slice(0, 5).join(", ")}${off.length > 5 ? " …" : ""}`, fix: "꺼져 있는 서버는 5분 안에 자동으로 맞춰지고, 켜진 서버는 다음에 다시 켤 때 맞춰져요." }
      : { id: "proxy", title: "마크 진짜 접속자 IP", status: "ok", detail: "Paper 계열 서버 모두 준비됐어요." };
  }, "proxy", "마크 진짜 접속자 IP"));

  // 10) 패널 포트 주소 0.0.0.0
  checks.push(safe(async () => {
    if (!active) return { id: "alloc", title: "패널 포트 주소", status: "skip", detail: "게이트웨이가 없어요." };
    const list = await db.select().from(t.servers).where(and(eq(t.servers.status, "ACTIVE"), eq(t.servers.backend, "PTERODACTYL"))).limit(5);
    const bad = new Set<string>();
    let seen = 0;
    for (const s of list) {
      const allocs = await pteroClient.allocations(s.pteroIdentifier!).catch(() => null);
      if (!allocs) continue;
      seen++;
      for (const a of allocs) if (a.ip !== "0.0.0.0") bad.add(a.ip);
    }
    if (list.length && !seen) return { id: "alloc", title: "패널 포트 주소", status: "warn", detail: "게임 패널에 연결하지 못해서 확인하지 못했어요." };
    return bad.size ? { id: "alloc", title: "패널 포트 주소", status: "fail", detail: `할당 IP 가 ${[...bad].join(", ")} 예요. 터널로 들어온 손님을 받지 못해요.`, fix: "Pterodactyl 노드 › Allocation 을 0.0.0.0 으로 다시 만들어 주세요." }
      : { id: "alloc", title: "패널 포트 주소", status: list.length ? "ok" : "skip", detail: list.length ? "모두 0.0.0.0 이에요." : "확인할 서버가 없어요." };
  }, "alloc", "패널 포트 주소"));

  // 11) Cloudflare 기본 보안 · 나라 목록 · 회선 속도
  checks.push(safe(async () => {
    if (!cfOn) return { id: "base", title: "Cloudflare 기본 보안", status: "skip", detail: "Cloudflare API 가 없어요." };
    const st = await cloudflareStatus();
    const bad = st.zones.filter((z) => !z.security || !z.security.alwaysHttps || !["1.2", "1.3"].includes(z.security.minTls) || z.security.botFight === false).map((z) => z.base);
    return bad.length ? { id: "base", title: "Cloudflare 기본 보안", status: "warn", detail: `권장 설정이 안 된 도메인: ${bad.join(", ")}`, action: "baseline" }
      : { id: "base", title: "Cloudflare 기본 보안", status: "ok", detail: "HTTPS 강제 · TLS 1.2+ · Bot Fight 켜짐" };
  }, "base", "Cloudflare 기본 보안"));
  checks.push(safe(async () => {
    if (!online.length) return { id: "agent", title: "게이트웨이 설정", status: "skip", detail: "살아 있는 게이트웨이가 없어요." };
    const msgs: string[] = [];
    for (const g of online) {
      const s = (g.stats ?? {}) as { linkMbps?: number; geoFail?: string[] };
      if (!s.linkMbps) msgs.push(`${g.name}: SHIELD_LINK_MBPS 없음 (회선 포화 알림 꺼짐)`);
      if (s.geoFail?.length) msgs.push(`${g.name}: 나라 목록 못 받음 ${s.geoFail.join(", ")}`);
    }
    return msgs.length ? { id: "agent", title: "게이트웨이 설정", status: "warn", detail: msgs.join(" · ") } : { id: "agent", title: "게이트웨이 설정", status: "ok", detail: "회선 알림 · 나라 목록 모두 정상" };
  }, "agent", "게이트웨이 설정"));

  return Promise.all(checks);
}

/** 우리 웹 주소 (대시보드 · 사이트 · 패널 · 서브도메인 사이트 와일드카드)를 Tunnel CNAME(프록시)로 바꾼다 */
export async function moveWebToTunnel(): Promise<string[]> {
  const target = tunnelTarget();
  if (!target) throw new Error("CF_TUNNEL_ID 가 없어요.");
  const { subdomainBases } = await import("./cloudflare");
  const names = [...mainHosts().map((m) => m.hostname), ...subdomainBases().map((b) => `*.${b}`)];
  const done: string[] = [];
  for (const name of names) {
    const z = await zoneOfName(name.replace(/^\*\./, ""));
    const cur = await cf<{ id: string; type: string; content: string; proxied?: boolean }[]>("GET", `/zones/${z}/dns_records?name=${encodeURIComponent(name)}&per_page=100`);
    if (cur.length === 1 && cur[0]!.type === "CNAME" && cur[0]!.content === target && cur[0]!.proxied) continue;
    for (const r of cur) if (["A", "AAAA", "CNAME"].includes(r.type)) await cf("DELETE", `/zones/${z}/dns_records/${r.id}`);
    await cf("POST", `/zones/${z}/dns_records`, { type: "CNAME", name, content: target, proxied: true, comment: "Audefend Tunnel (자동)" });
    done.push(name);
  }
  return done;
}

