// OpenProvider API (도메인 등록 업체). https://docs.openprovider.com
// 환경변수: OPENPROVIDER_USERNAME · OPENPROVIDER_PASSWORD (API 사용자), OPENPROVIDER_HANDLE (등록자 · 관리자 연락처 핸들, 예: AB123456-KR)
// OpenProvider 대시보드 › 설정 › API 에서 우리 서버 IP 를 허용 목록에 넣어야 로그인된다.
const API = process.env.OPENPROVIDER_API ?? "https://api.openprovider.eu/v1beta";

export const openproviderReady = () => !!(process.env.OPENPROVIDER_USERNAME && process.env.OPENPROVIDER_PASSWORD);

let token: { value: string; at: number } | null = null;
async function auth(): Promise<string> {
  // 토큰은 48시간 유효. 넉넉히 12시간마다 새로
  if (token && Date.now() - token.at < 12 * 3600_000) return token.value;
  const r = await fetch(`${API}/auth/login`, {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ username: process.env.OPENPROVIDER_USERNAME, password: process.env.OPENPROVIDER_PASSWORD, ip: "0.0.0.0" }),
  });
  const j = (await r.json()) as { data?: { token?: string }; desc?: string };
  if (!j.data?.token) throw new Error(`OpenProvider 로그인 실패: ${j.desc ?? r.status}`);
  token = { value: j.data.token, at: Date.now() };
  return token.value;
}

async function op<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    method, signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${await auth()}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const j = (await r.json()) as { code: number; desc?: string; data: T };
  if (j.code !== 0) throw new Error(`OpenProvider 오류 ${j.code}: ${j.desc ?? ""}`);
  return j.data;
}

/** example.co.kr → { name: "example", extension: "co.kr" } */
const split = (domain: string) => { const i = domain.indexOf("."); return { name: domain.slice(0, i), extension: domain.slice(i + 1) }; };

export type Money = { price: number; currency: string };
export type OpCheck = { domain: string; status: "available" | "taken" | "unknown"; /** 첫해 원가 */ cost: Money | null; premium: boolean };
type OpPrice = { reseller?: Money };

/** 여러 도메인을 한 번에 확인 (값은 우리 원가: 리셀러 가격) */
export async function opCheck(domains: string[]): Promise<OpCheck[]> {
  const d = await op<{ results: { domain: string; status: string; is_premium?: boolean; price?: OpPrice }[] }>("POST", "/domains/check", {
    domains: domains.map(split), with_price: true,
  });
  return domains.map((name) => {
    const r = d.results.find((x) => x.domain === name);
    return { domain: name, status: !r ? "unknown" : r.status === "free" ? "available" : r.status === "active" ? "taken" : "unknown", cost: r?.price?.reseller ?? null, premium: !!r?.is_premium };
  });
}
/** 1년 연장 원가 */
export async function opRenewCost(domain: string): Promise<Money | null> {
  const x = split(domain), q = new URLSearchParams({ "domain.name": x.name, "domain.extension": x.extension, operation: "renew", period: "1" });
  return (await op<{ price?: OpPrice }>("GET", `/domains/prices?${q}`)).price?.reseller ?? null;
}

/** 등록. 네임서버는 Cloudflare 것으로 바로 넣는다 */
export async function opRegister(domain: string, years: number, nameServers: string[]) {
  const handle = process.env.OPENPROVIDER_HANDLE;
  if (!handle) throw new Error("OPENPROVIDER_HANDLE 이 없어요.");
  return op<{ id: number; status: string; expiration_date?: string }>("POST", "/domains", {
    domain: split(domain), period: Math.max(1, Math.min(10, years)),
    owner_handle: handle, admin_handle: handle, tech_handle: handle, billing_handle: handle,
    name_servers: nameServers.map((name) => ({ name })), autorenew: "off", is_locked: true,
  });
}

/** 기간 연장 */
export async function opRenew(domainId: number, years: number) {
  return op<{ status: string }>("POST", `/domains/${domainId}/renew`, { period: years });
}

/** 이름으로 도메인 번호 찾기 */
export async function opFind(domain: string): Promise<number | null> {
  const d = await op<{ results?: { id: number; domain: { name: string; extension: string } }[] }>("GET", `/domains?full_name=${encodeURIComponent(domain)}&limit=5`);
  return d.results?.find((x) => `${x.domain.name}.${x.domain.extension}` === domain)?.id ?? null;
}
/** 네임서버 · 이전 잠금 · 등록자 정보 숨기기 · DNSSEC */
export const opUpdate = (id: number, patch: Record<string, unknown>) => op<{ status: string }>("PUT", `/domains/${id}`, patch);
export async function opAuthCode(id: number): Promise<string | null> {
  return (await op<{ auth_code?: string }>("GET", `/domains/${id}/authcode`)).auth_code || null;
}
export async function opInfo(id: number) {
  const d = await op<{ is_locked?: boolean; is_private_whois_enabled?: boolean; expiration_date?: string; name_servers?: { name: string }[] }>("GET", `/domains/${id}`);
  const exp = d.expiration_date ? new Date(d.expiration_date.replace(" ", "T") + (/[zZ]|[+-]\d\d:/.test(d.expiration_date) ? "" : "Z")) : null;
  return { locked: !!d.is_locked, whoisPrivacy: !!d.is_private_whois_enabled, expiresAt: exp && !isNaN(exp.getTime()) ? exp : null, nameServers: (d.name_servers ?? []).map((x) => x.name.toLowerCase()) };
}
