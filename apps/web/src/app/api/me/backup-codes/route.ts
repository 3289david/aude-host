import { z } from "zod";
import { db, t, eq, and, isNull, count } from "@aude/db";
import { route, requireUser, body, bad } from "@/lib/http";
import { checkSecond, newBackupCodes } from "@/lib/twofactor";
import { logActivity } from "@aude/core/activity";

export const GET = route(async () => {
  const u = await requireUser();
  const [n] = await db.select({ n: count() }).from(t.userBackupCodes).where(and(eq(t.userBackupCodes.userId, u.id), isNull(t.userBackupCodes.usedAt)));
  return { left: n?.n ?? 0 };
});
/** 새로 만들기 (인증 앱의 숫자로 본인 확인). 코드는 이때 한 번만 보여 준다 */
export const POST = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ code: z.string().max(20) }));
  if (!u.totpEnabled) throw bad("먼저 2단계 인증을 켜 주세요.");
  if (!(await checkSecond(u, b.code))) throw bad("코드가 맞지 않아요.");
  await logActivity({ userId: u.id, action: "backup_codes.created" });
  return { codes: await newBackupCodes(u.id) };
});
