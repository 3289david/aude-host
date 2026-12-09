import { NextResponse, type NextRequest } from "next/server";
import { REF_COOKIE, validRefCode } from "@aude/core/referral";
import { cookieDomain } from "@/lib/session";

/** 친구 초대 링크: 코드를 30일 동안 기억하고 가입 페이지로 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toLowerCase();
  const base = process.env.APP_URL || req.nextUrl.origin;
  const res = NextResponse.redirect(new URL(validRefCode(code) ? "/register?invited=1" : "/register", base), 307);
  if (validRefCode(code)) res.cookies.set(REF_COOKIE, code, { path: "/", maxAge: 30 * 86400, httpOnly: true, sameSite: "lax", secure: base.startsWith("https"), domain: cookieDomain() });
  return res;
}
