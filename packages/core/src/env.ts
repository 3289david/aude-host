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
  const base = (process.env.APP_URL ?? "https://dash.audest.kr").replace(/\/$/, "");
  return base + path;
}

// ── 서비스마다 다른 주소 (안 정하면 모두 APP_URL 한 곳) ──
const at = (base: string | undefined, path: string) => `${(base || process.env.APP_URL || "https://dash.audest.kr").replace(/\/$/, "")}${path}`;
/** accounts.audest.kr: 로그인 · 계정 · Audest Identity */
export const accountsUrl = (path = "") => at(process.env.ACCOUNTS_URL, path);
/** domain.audest.kr: Audest Domains */
export const domainUrl = (path = "") => at(process.env.DOMAIN_URL, path);
/** business-dash.audest.kr: 워크스페이스 · 기업 관리 (안 정하면 business 주소에서) */
export const businessDashUrl = (path = "") => at(process.env.BUSINESS_DASH_URL || process.env.BUSINESS_URL, path);
/** docs.audest.kr: 사용 가이드 · 자주 묻는 질문 · API 문서 ("/identity" 처럼 글 이름만) */
export const docsUrl = (path = "/") => (process.env.DOCS_URL ? at(process.env.DOCS_URL, path) : at(process.env.MARKETING_URL, /^\/faq/.test(path) ? path : `/docs${path === "/" ? "" : path}`));
/** status.audest.kr: 서비스 상태 · 서버 상태 페이지 ("/" 는 전체 상태, "/slug" 는 서버 하나) */
export const statusUrl = (path = "/") => (process.env.STATUS_URL ? at(process.env.STATUS_URL, path === "/" ? "/" : `/status${path}`) : at(process.env.MARKETING_URL, `/status${path === "/" ? "" : path}`));
/** s3.audest.kr: S3 호환 API */
export const s3Url = () => (process.env.S3_URL || "https://s3.audest.kr").replace(/\/$/, "");
/** api.audest.kr: 공개 API 와 밖에서 부르는 웹훅 ("/v1/servers", "/phone/voice") */
export const apiUrl = (path = "") => (process.env.API_URL ? at(process.env.API_URL, path) : appUrl(`/api${path}`));
/** map.audest.kr: 마크 실시간 지도 공유 주소 (map.audest.kr/이름). 안 정하면 운영에선 map.audest.kr, 로컬에선 /map */
export const mapUrl = (slug: string) => { const b = process.env.MAP_URL || (process.env.NODE_ENV === "production" ? "https://map.audest.kr" : ""); return b ? `${b.replace(/\/$/, "")}/${slug}` : appUrl(`/map/${slug}`); };
/** link.audest.kr: 화이트리스트 등록 링크 (link.audest.kr/코드). 안 정하면 운영에선 link.audest.kr, 로컬에선 /join */
export const linkUrl = (token: string) => { const b = process.env.LINK_URL || (process.env.NODE_ENV === "production" ? "https://link.audest.kr" : ""); return b ? `${b.replace(/\/$/, "")}/${token}` : appUrl(`/join/${token}`); };
/** business.audest.kr: 기업 소개 · 도입 문의 */
export const businessUrl = (path = "") => at(process.env.BUSINESS_URL, path);
