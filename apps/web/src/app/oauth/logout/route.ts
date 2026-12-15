import { NextResponse, type NextRequest } from "next/server";
import { readLogout } from "@aude/core/identity";
import { accountsUrl } from "@aude/core/env";
import { getUser, destroySession } from "@/lib/session";

/** 서비스가 보낸 로그아웃 (RP-Initiated Logout). 우리가 준 ID 토큰이 있으면 바로, 없으면 사용자에게 묻는다 */
export async function GET(req: NextRequest) {
  const q = Object.fromEntries(req.nextUrl.searchParams) as Record<string, string>;
  const user = await getUser();
  const r = await readLogout(q, user?.id ?? null);
  if (!user) return NextResponse.redirect(r.to ?? accountsUrl("/login"));
  if (!r.trusted) return NextResponse.redirect(accountsUrl(`/oauth/confirm?${req.nextUrl.searchParams}`));
  await destroySession();
  return NextResponse.redirect(r.to ?? accountsUrl("/login"));
}
