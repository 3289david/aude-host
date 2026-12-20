import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { finishSaml } from "@aude/core/sso";
import { appUrl, accountsUrl } from "@aude/core/env";
import { createSession, clientIp } from "@/lib/session";
import { recordLogin } from "@/lib/auth";
import { rateLimit } from "@/lib/http";

/** SAML ACS: 회사 로그인 서비스가 응답을 POST 로 보내는 곳 */
export async function POST(req: NextRequest) {
  const jar = await cookies();
  const cookie = jar.get("aude_sso")?.value ?? "";
  jar.set("aude_sso", "", { path: "/api/auth/sso", maxAge: 0, secure: true, sameSite: "none" });
  try {
    await rateLimit(`saml:${await clientIp()}`, 30, 600);
    const f = await req.formData();
    const userId = await finishSaml(String(f.get("SAMLResponse") ?? ""), String(f.get("RelayState") ?? ""), cookie, await clientIp());
    await createSession(userId, "sso");
    await recordLogin(userId, null, "sso");
    return NextResponse.redirect(appUrl("/workspaces"), 303);
  } catch (e) {
    return NextResponse.redirect(accountsUrl(`/login?error=${encodeURIComponent(e instanceof Error ? e.message : "SSO 로그인 실패")}`), 303);
  }
}
