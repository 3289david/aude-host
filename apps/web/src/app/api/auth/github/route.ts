import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { githubAuthorizeUrl } from "@aude/core/github";
import { randomToken } from "@aude/core/security";
import { route, requireUser } from "@/lib/http";

export const GET = route(async () => {
  await requireUser();
  const state = randomToken(16);
  (await cookies()).set("aude_gh_state", state, { httpOnly: true, sameSite: "lax", maxAge: 600, path: "/" });
  return NextResponse.redirect(githubAuthorizeUrl(state));
});
