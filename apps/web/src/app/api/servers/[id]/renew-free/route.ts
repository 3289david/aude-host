import { db, t, eq } from "@aude/db";
import { extendServer, FREE_PERIOD_DAYS } from "@aude/core/provisioning";
import { route, requireServer, bad } from "@/lib/http";

/** 무료 서버 갱신: 만료 2일 전부터 가능, 7일 연장 (최대 7일 앞까지만) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "billing");
  const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, a.server.planId) });
  if (!plan?.isFree) throw bad("무료 서버가 아니에요.");
  const left = a.server.expiresAt.getTime() - Date.now();
  if (left > 2 * 86400_000) throw bad("만료 2일 전부터 갱신할 수 있어요.");
  if (a.server.status === "DELETED") throw bad("삭제된 서버예요.");
  await extendServer(id, FREE_PERIOD_DAYS, a.user.id, "free-renew");
  return { ok: true };
});
