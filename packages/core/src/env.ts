// 환경변수 접근 헬퍼. 필요한 시점에만 검사해서 빌드 단계에서 실패하지 않게 한다.
export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`환경변수 ${name} 이(가) 설정되지 않았어요.`);
  return v;
}

export function envOpt(name: string, fallback?: string): string | undefined {
  return process.env[name] ?? fallback;
}

export const APP_NAME = "Audest";

export function appUrl(path = ""): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return base + path;
}

// ── 서비스마다 다른 주소 (안 정하면 모두 APP_URL 한 곳) ──
const at = (base: string | undefined, path: string) => `${(base || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}${path}`;
/** accounts.audest.kr: 로그인 · 계정 · Audest Identity */
export const accountsUrl = (path = "") => at(process.env.ACCOUNTS_URL, path);
/** domain.audest.kr: Audest Domains */
export const domainUrl = (path = "") => at(process.env.DOMAIN_URL, path);
/** business.audest.kr: 워크스페이스 · 기업 기능 */
export const businessUrl = (path = "") => at(process.env.BUSINESS_URL, path);
