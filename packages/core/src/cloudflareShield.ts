// Aude Shield 의 Cloudflare 연동 (무료 플랜만 사용. Spectrum 없음)
//   - 존 기본 보안: 보안 수준, Bot Fight Mode, HTTPS 강제, 최소 TLS, 브라우저 검사
//   - 긴급 방어: Under Attack 모드
//   - Rate Limiting: 무료 플랜 1개 규칙 (IP 당 10초 요청 수)
//   - Tunnel: 웹 호스트 → 집 서버 웹 Shield 프록시 (원본 IP 숨김)
// 무료 플랜은 WAF 사용자 규칙이 5개뿐이라 고객별 규칙은 원본(웹 Shield)에서 적용한다.
import { db, t, eq } from "@aude/db";
import { cf, zoneFor, subdomainBases } from "./cloudflare";

const ready = () => !!process.env.CF_API_TOKEN;
/** 존 ID 를 아는 도메인만 (하나가 빠져도 나머지는 그대로) */
export const zones = () => subdomainBases().flatMap((base) => { try { return [{ base, id: zoneFor(base) }]; } catch { return []; } });
const missing = () => subdomainBases().filter((base) => { try { zoneFor(base); return false; } catch { return true; } });

type Setting = { id: string; value: unknown };

/** 한 존의 지금 보안 설정 */
export async function zoneSecurity(zoneId: string) {
  const list = await cf<Setting[]>("GET", `/zones/${zoneId}/settings`);
  const v = (id: string) => list.find((x) => x.id === id)?.value;
  const bot = await cf<{ fight_mode?: boolean }>("GET", `/zones/${zoneId}/bot_management`).catch(() => ({ fight_mode: undefined }));
  return {
    securityLevel: String(v("security_level") ?? ""),
    underAttack: v("security_level") === "under_attack",
    alwaysHttps: v("always_use_https") === "on",
    minTls: String(v("min_tls_version") ?? ""),
    browserCheck: v("browser_check") === "on",
    botFight: bot.fight_mode ?? null,
  };
}

/** 권장 기본값 적용 (무료 플랜에서 되는 것만) */
export async function applyBaseline(zoneId: string) {
  const set = (id: string, value: unknown) => cf("PATCH", `/zones/${zoneId}/settings/${id}`, { value });
  await set("always_use_https", "on");
  await set("min_tls_version", "1.2");
  await set("browser_check", "on");
  await set("security_level", "medium");
  await cf("PUT", `/zones/${zoneId}/bot_management`, { fight_mode: true }).catch(() => undefined);
  await setRateLimit(zoneId, Number(process.env.SHIELD_CF_RATE ?? 200));
}

/** Under Attack (모든 방문자 확인 화면) 켜기/끄기 */
export async function setUnderAttack(zoneId: string, on: boolean) {
  await cf("PATCH", `/zones/${zoneId}/settings/security_level`, { value: on ? "under_attack" : "medium" });
}

/** 무료 플랜 Rate Limiting 규칙 1개: IP 하나가 10초에 limit 번 넘게 요청하면 10초 막기 */
export async function setRateLimit(zoneId: string, limit: number) {
  await cf("PUT", `/zones/${zoneId}/rulesets/phases/http_ratelimit/entrypoint`, {
    rules: [{
      description: "Aude Shield: IP 당 요청 제한",
      expression: "(http.request.uri.path ne \"/favicon.ico\")",
      action: "block",
      ratelimit: { characteristics: ["cf.colo.id", "ip.src"], period: 10, requests_per_period: Math.max(10, limit), mitigation_timeout: 10 },
    }],
  });
}

// ───────── Tunnel (원본 IP 숨김) ─────────
/** 웹 Shield 프록시 주소 (집 서버에서 cloudflared 가 넘겨줄 곳) */
const webShield = () => process.env.SHIELD_WEB_PROXY || "http://127.0.0.1:8787";
const siteOrigin = () => process.env.SHIELD_SITE_ORIGIN || "http://127.0.0.1:3000";

const hostOf = (u?: string) => { try { return u ? new URL(u).hostname.toLowerCase() : ""; } catch { return ""; } };

/**
 * 우리 서비스의 웹 주소 (모두 Tunnel 로 받아 집 IP 를 숨긴다)
 *  - 대시보드 · 사이트 (APP_URL · MARKETING_URL · ACCOUNTS_URL · DOMAIN_URL · BUSINESS_URL · BUSINESS_DASH_URL · API_URL · DOCS_URL) → 앱 (SHIELD_SITE_ORIGIN)
 *  - 게임 패널 (PTERO_URL) → SHIELD_PANEL_ORIGIN (예: http://127.0.0.1:8081). 비우면 넣지 않음
 *  - 그 밖: CF_TUNNEL_EXTRA="node1.audest.kr=http://127.0.0.1:8080,..." (Wings 등)
 */
export function mainHosts(): { hostname: string; service: string }[] {
  const out: { hostname: string; service: string }[] = [];
  for (const h of [process.env.APP_URL, process.env.MARKETING_URL, process.env.ACCOUNTS_URL, process.env.DOMAIN_URL, process.env.BUSINESS_URL, process.env.BUSINESS_DASH_URL, process.env.API_URL, process.env.DOCS_URL, process.env.S3_URL].map((u) => hostOf(u))) if (h) out.push({ hostname: h, service: siteOrigin() });
  const panel = hostOf(process.env.PTERO_URL);
  if (panel && process.env.SHIELD_PANEL_ORIGIN) out.push({ hostname: panel, service: process.env.SHIELD_PANEL_ORIGIN });
  for (const x of (process.env.CF_TUNNEL_EXTRA ?? "").split(",")) {
    const i = x.indexOf("=");
    if (i > 0) out.push({ hostname: x.slice(0, i).trim().toLowerCase(), service: x.slice(i + 1).trim() });
  }
  return [...new Map(out.map((o) => [o.hostname, o])).values()];
}

/** 모든 웹 호스트를 Tunnel 경로에 넣는다: 우리 사이트 · 패널 → 그대로, 고객 앱 → 웹 Shield, 정적 사이트 → 웹사이트 서버 */
export async function syncTunnel(): Promise<{ hosts: number }> {
  const acc = process.env.CF_ACCOUNT_ID, tunnel = process.env.CF_TUNNEL_ID;
  if (!ready() || !acc || !tunnel) throw new Error("CF_ACCOUNT_ID · CF_TUNNEL_ID 를 먼저 넣어 주세요.");
  const apps = await db.select({ host: t.domains.hostname }).from(t.domains).innerJoin(t.shieldPolicies, eq(t.shieldPolicies.serverId, t.domains.serverId)).where(eq(t.shieldPolicies.mode, "CLOUDFLARE"));
  const sites = await db.select({ host: t.siteDomains.hostname }).from(t.siteDomains).catch(() => [] as { host: string }[]);
  const api = hostOf(process.env.API_URL);
  const ingress = [
    // 실시간 통화(WebSocket)는 웹이 아니라 통화 서버로. 같은 호스트의 다른 경로보다 먼저 와야 한다
    ...(api ? [{ hostname: api, path: "^/phone/stream", service: process.env.VOICE_ORIGIN || "http://127.0.0.1:3010" }] : []),
    ...mainHosts(),
    ...apps.map((a) => ({ hostname: a.host, service: webShield(), originRequest: { httpHostHeader: a.host } })),
    ...sites.map((x) => ({ hostname: x.host, service: siteOrigin() })),
    // 서브도메인 사이트(예: myshop.mine.pub)는 와일드카드로
    ...subdomainBases().map((b) => ({ hostname: `*.${b}`, service: siteOrigin() })),
    { service: "http_status:404" },
  ];
  await cf("PUT", `/accounts/${acc}/cfd_tunnel/${tunnel}/configurations`, { config: { ingress } });
  return { hosts: ingress.length - 1 };
}

/** 관리자 화면: 존들 상태 + 연동 여부 */
export async function cloudflareStatus() {
  if (!ready()) return { ready: false, tunnel: false, zones: [] as { base: string; id: string; security: Awaited<ReturnType<typeof zoneSecurity>> | null; error?: string }[] };
  const out = [];
  for (const z of zones()) {
    try { out.push({ ...z, security: await zoneSecurity(z.id) }); }
    catch (e) { out.push({ ...z, security: null, error: e instanceof Error ? e.message : String(e) }); }
  }
  for (const base of missing()) out.push({ base, id: "", security: null, error: "존 ID 가 설정되지 않았어요." });
  return { ready: true, tunnel: !!(process.env.CF_ACCOUNT_ID && process.env.CF_TUNNEL_ID), zones: out };
}
