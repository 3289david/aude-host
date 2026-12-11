import { z } from "zod";
import { verifyPassword } from "@aude/core/security";
import { deleteAccount, deletionPreview } from "@aude/core/account";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";
import { destroySession } from "@/lib/session";

/** 탈퇴하면 지워질 것 미리 보기 */
export const GET = route(async () => {
  const u = await requireUser();
  return deletionPreview(u.id);
});

/** 회원 탈퇴: 비밀번호가 있으면 비밀번호로, 없으면(소셜 로그인) '탈퇴' 를 적어서 확인 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`delete-account:${u.id}`, 5, 3600);
  const b = await body(req, z.object({ password: z.string().max(200).optional(), confirm: z.string().max(20) }));
  if (b.confirm.trim() !== "탈퇴") throw bad("확인 칸에 '탈퇴' 를 적어 주세요.");
  if (u.passwordHash && !verifyPassword(b.password ?? "", u.passwordHash)) throw bad("비밀번호가 맞지 않아요.");
  try { await deleteAccount(u.id); } catch (e) { throw bad(e instanceof Error ? e.message : "탈퇴하지 못했어요."); }
  await destroySession();
  return { ok: true };
});
