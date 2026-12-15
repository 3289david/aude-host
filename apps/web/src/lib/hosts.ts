import "server-only";
import { appUrl, accountsUrl, domainUrl, businessUrl, businessDashUrl, cloudUrl } from "@aude/core/env";
import { safeNext } from "@aude/core/safeNext";

const originOf = (u: string | undefined) => { try { return u ? new URL(u).origin : ""; } catch { return ""; } };
/** 로그인 뒤 돌아갈 전체 주소. 우리 서비스 주소만 받는다 (밖으로 보내는 링크로 쓰지 못하게) */
export function nextUrl(next: string | null | undefined, fallback = "/dashboard"): string {
  if (next && /^https?:\/\//i.test(next)) {
    const ours = [appUrl(), accountsUrl(), domainUrl(), businessUrl(), businessDashUrl(), cloudUrl(), process.env.MARKETING_URL].map(originOf);
    try { const u = new URL(next); if (ours.includes(u.origin)) return u.toString(); } catch { /* 잘못된 주소 */ }
    return appUrl(fallback);
  }
  const p = safeNext(next, fallback);
  return (/^\/(account|oauth|qr)(\/|\?|$)/.test(p) ? accountsUrl : appUrl)(p);
}
