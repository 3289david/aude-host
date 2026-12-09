import { cookies } from "next/headers";
import { attachReferral, REF_COOKIE } from "@aude/core/referral";
import { cookieDomain } from "@/lib/session";

/** 가입 직후: 초대 링크로 들어왔으면 초대한 사람을 붙이고 쿠키를 지운다 */
export async function attachReferralFromCookie(userId: string) {
  try {
    const jar = await cookies();
    const code = jar.get(REF_COOKIE)?.value;
    if (!code) return;
    await attachReferral(userId, code);
    jar.set(REF_COOKIE, "", { path: "/", maxAge: 0, domain: cookieDomain() });
  } catch (e) {
    console.error("[referral] attach 실패", e);
  }
}
