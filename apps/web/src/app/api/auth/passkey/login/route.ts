import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { route, body, rateLimit, HttpError } from "@/lib/http";
import { authenticationOptions, verifyPasskeyLogin } from "@/lib/passkey";
import { createSession, clientIp } from "@/lib/session";
import { recordLogin } from "@/lib/auth";

/** 패스키 로그인: GET 으로 문제를 받고, POST 로 기기의 서명을 보낸다 */
export const GET = route(async () => {
  await rateLimit(`pk-login:${await clientIp()}`, 30, 600);
  return authenticationOptions();
});

export const POST = route(async (req) => {
  await rateLimit(`pk-login-verify:${await clientIp()}`, 20, 600);
  const b = await body(req, z.object({ response: z.any(), fingerprint: z.string().max(128).optional() }));
  const userId = await verifyPasskeyLogin(b.response);
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!u || u.deletedAt) throw new HttpError(401, "계정을 찾을 수 없어요.");
  if (u.banned) throw new HttpError(403, `이용이 제한된 계정이에요. ${u.banReason ?? ""}`);
  await createSession(u.id);
  await recordLogin(u.id, b.fingerprint, "passkey");
  return { ok: true };
});
