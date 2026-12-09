import { refreshEmailAlias, deleteEmailAlias } from "@aude/core/freeTools";
import { route, requireUser, rateLimit } from "@/lib/http";

/** 받는 메일 확인을 마쳤는지 다시 보기 */
export const POST = route<{ aid: string }>(async (_req, { aid }) => {
  const u = await requireUser();
  await rateLimit(`email-refresh:${u.id}`, 30, 3600);
  return refreshEmailAlias(u.id, aid);
});

export const DELETE = route<{ aid: string }>(async (_req, { aid }) => {
  const u = await requireUser();
  await deleteEmailAlias(u.id, aid);
  return { ok: true };
});
