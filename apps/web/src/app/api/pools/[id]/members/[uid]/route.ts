import { removePoolMember } from "@aude/core/pools";
import { route, requireUser, bad } from "@/lib/http";

/** 공유 해제 (소유자) 또는 나가기 (본인) */
export const DELETE = route<{ id: string; uid: string }>(async (_req, { id, uid }) => {
  const u = await requireUser();
  try { await removePoolMember(u.id, id, uid); } catch (e) { throw bad(e instanceof Error ? e.message : "처리하지 못했어요."); }
  return { ok: true };
});
