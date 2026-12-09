import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { verifyTotp, decrypt } from "@aude/core/security";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`totp:${u.id}`, 5, 300);
  const b = await body(req, z.object({ code: z.string().regex(/^\d{6}$/) }));
  if (!u.totpSecret) throw bad("먼저 설정을 시작하세요.");
  if (!verifyTotp(decrypt(u.totpSecret), b.code)) throw bad("코드가 올바르지 않아요.");
  await db.update(t.users).set({ totpEnabled: true }).where(eq(t.users.id, u.id));
  return { ok: true };
});
