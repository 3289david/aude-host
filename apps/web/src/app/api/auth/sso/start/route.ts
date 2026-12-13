import { z } from "zod";
import { cookies } from "next/headers";
import { startSso } from "@aude/core/sso";
import { route, body, bad, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 회사 이메일로 SSO 시작 → 회사 로그인 화면 주소 */
export const POST = route(async (req) => {
  await rateLimit(`sso-start:${await clientIp()}`, 30, 600);
  const b = await body(req, z.object({ email: z.string().email().max(200) }));
  try {
    const r = await startSso(b.email);
    (await cookies()).set("aude_sso", r.cookie, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/auth/sso", maxAge: 600 });
    return { url: r.url };
  } catch (e) { throw bad(e instanceof Error ? e.message : "SSO 를 시작하지 못했어요."); }
});
