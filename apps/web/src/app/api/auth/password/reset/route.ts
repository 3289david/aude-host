import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { hashPassword } from "@aude/core/security";
import { route, body, bad } from "@/lib/http";
import { consumeEmailToken } from "@/lib/auth";

export const POST = route(async (req) => {
  const b = await body(req, z.object({ token: z.string().min(10), password: z.string().min(8).max(200) }));
  const row = await consumeEmailToken(b.token, "RESET");
  if (!row) throw bad("만료되었거나 잘못된 링크입니다.");
  await db.update(t.users).set({ passwordHash: hashPassword(b.password) }).where(eq(t.users.id, row.userId));
  await db.delete(t.sessions).where(eq(t.sessions.userId, row.userId));
  return { ok: true };
});
