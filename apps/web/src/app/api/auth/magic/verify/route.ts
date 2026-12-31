import { z } from "zod";
import { db, t, eq, and, gt, isNull } from "@aude/db";
import { sha256 } from "@aude/core/security";
import { route, body, bad, rateLimit, HttpError } from "@/lib/http";
import { clientIp, createSession } from "@/lib/session";
import { consumeEmailToken, recordLogin } from "@/lib/auth";
import { claimUnverified } from "@aude/core/accountClaim";
import { checkSecond } from "@/lib/twofactor";

/** 메일 링크 확인. 2단계 인증을 켠 사람은 코드까지 맞아야 링크를 쓴 것으로 한다 */
export const POST = route(async (req) => {
  await rateLimit(`magic-verify:${await clientIp()}`, 30, 600);
  const b = await body(req, z.object({ token: z.string().min(10).max(200), totp: z.string().max(20).optional() }));
  const row = await db.query.emailTokens.findFirst({ where: and(eq(t.emailTokens.tokenHash, sha256(b.token)), eq(t.emailTokens.type, "MAGIC"), isNull(t.emailTokens.usedAt), gt(t.emailTokens.expiresAt, new Date())) });
  const u = row && await db.query.users.findFirst({ where: eq(t.users.id, row.userId) });
  if (!u || u.banned || u.deletedAt) throw bad("만료됐거나 이미 쓴 링크예요. 로그인 화면에서 다시 받아 주세요.");
  if (u.totpEnabled && u.emailVerifiedAt) {
    if (!b.totp) return { needsTotp: true };
    if (!(await checkSecond(u, b.totp))) throw new HttpError(401, "코드가 맞지 않아요.");
  }
  if (!(await consumeEmailToken(b.token, "MAGIC"))) throw bad("이미 쓴 링크예요.");
  await claimUnverified(u.id); // 처음 확인된 메일 주인: 먼저 가입해 둔 사람의 로그인 방법을 지운다
  await createSession(u.id);
  await recordLogin(u.id, null, "magic");
  return { ok: true };
});
