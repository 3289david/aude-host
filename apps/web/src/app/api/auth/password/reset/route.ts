import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { hashPassword } from "@aude/core/security";
import { claimUnverified } from "@aude/core/accountClaim";
import { route, body, bad, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";
import { consumeEmailToken } from "@/lib/auth";

export const POST = route(async (req) => {
  await rateLimit(`reset:${await clientIp()}`, 30, 600);
  const b = await body(req, z.object({ token: z.string().min(10), password: z.string().min(8).max(200) }));
  const row = await consumeEmailToken(b.token, "RESET");
  if (!row) throw bad("만료되었거나 잘못된 링크예요.");
  await claimUnverified(row.userId); // 메일 주인이 확인됐으니 다른 사람이 넣어 둔 로그인 방법은 지운다
  await db.update(t.users).set({ passwordHash: hashPassword(b.password) }).where(eq(t.users.id, row.userId));
  await db.delete(t.sessions).where(eq(t.sessions.userId, row.userId));
  return { ok: true };
});
