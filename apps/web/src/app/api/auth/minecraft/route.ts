import { NextResponse } from "next/server";
import { accountsUrl } from "@aude/core/env";
import { randomToken } from "@aude/core/security";
import { cookies } from "next/headers";
import { getUser } from "@/lib/session";
import { route, bad } from "@/lib/http";
import { authorizeUrl, minecraftOn } from "@/lib/minecraftAuth";

/** ?join=링크코드&edition=java|bedrock → 화이트리스트 등록, 없으면 내 계정에 연결 */
export const GET = route(async (req) => {
  if (!minecraftOn()) throw bad("마인크래프트 계정 연결은 아직 준비 중이에요.");
  const q = req.nextUrl.searchParams, join = q.get("join");
  if (join && !/^[\w-]{8,64}$/.test(join)) throw bad("쓸 수 없는 링크예요.");
  if (!join && !(await getUser())) return NextResponse.redirect(accountsUrl("/login?next=/account?tab=links"));
  const state = randomToken(16), jar = await cookies();
  const opt = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/api/auth/minecraft" };
  jar.set("aude_minecraft_state", state, opt);
  jar.set("aude_minecraft_for", join ? `join:${q.get("edition") === "bedrock" ? "bedrock" : "java"}:${join}` : "me", opt);
  return NextResponse.redirect(authorizeUrl(state));
});
