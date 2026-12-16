import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { finishSso } from "@aude/core/sso";
import { appUrl, accountsUrl } from "@aude/core/env";
import { route } from "@/lib/http";
import { createSession, clientIp } from "@/lib/session";
import { recordLogin } from "@/lib/auth";

/** 회사 로그인을 마치고 돌아오는 곳 */
export const GET = route(async (req) => {
  const jar = await cookies();
  const cookie = jar.get("aude_sso")?.value ?? "";
  jar.delete({ name: "aude_sso", path: "/api/auth/sso" });
  const code = req.nextUrl.searchParams.get("code") ?? "", state = req.nextUrl.searchParams.get("state") ?? "";
  try {
    const userId = await finishSso(code, state, cookie, await clientIp());
    await createSession(userId, "sso");
    await recordLogin(userId, null, "sso");
    return NextResponse.redirect(appUrl("/workspaces"));
  } catch (e) {
    return NextResponse.redirect(accountsUrl(`/login?error=${encodeURIComponent(e instanceof Error ? e.message : "SSO 로그인 실패")}`));
  }
});
