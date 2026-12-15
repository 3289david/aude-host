import { NextResponse, type NextRequest } from "next/server";
import { readAuthorize, denyReason, approve, backWith, OAuthError, type AuthQuery } from "@aude/core/identity";
import { accountsUrl } from "@aude/core/env";
import { getUser, currentSession, clientIp } from "@/lib/session";

/** 동의 화면의 버튼. 화면이 보여 준 값을 믿지 않고 처음부터 다시 확인한다 */
export async function POST(req: NextRequest) {
  const go = (u: string) => NextResponse.redirect(u, 303);
  if (req.headers.get("origin") !== new URL(accountsUrl()).origin) return new NextResponse("forbidden", { status: 403 });
  const form = await req.formData(), q: AuthQuery = {};
  form.forEach((v, k) => { if (typeof v === "string" && k !== "decision") q[k as keyof AuthQuery] = v; });
  try {
    const r = await readAuthorize(q);
    const [user, session] = [await getUser(), await currentSession()];
    if (!user || !session) return go(accountsUrl(`/oauth/authorize?${new URLSearchParams(q as Record<string, string>)}`));
    if (form.get("decision") !== "allow") throw backWith(r, "access_denied", "user denied the request");
    const why = await denyReason(r, user, await clientIp());
    if (why) throw backWith(r, "access_denied", "user is not allowed to use this client");
    return go(await approve(r, user, session, await clientIp()));
  } catch (e) {
    if (e instanceof OAuthError) return e.redirect ? go(e.redirect) : new NextResponse(e.message, { status: 400, headers: { "content-type": "text/plain; charset=utf-8" } });
    throw e;
  }
}
