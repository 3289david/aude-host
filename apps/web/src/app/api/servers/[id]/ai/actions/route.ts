import { db, t, eq, and, desc } from "@aude/db";
import { AI_TOOL_LABELS } from "@aude/core/ai";
import { can } from "@aude/core/permissions";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "ai");
  // 다른 사람이 AI 에게 시킨 일(명령 · 파일 내용)은 서버 설정을 볼 수 있는 사람만
  const list = await db.select().from(t.aiActions).where(and(eq(t.aiActions.serverId, id), can(a.role, "settings") ? undefined : eq(t.aiActions.userId, a.user.id))).orderBy(desc(t.aiActions.createdAt)).limit(100);
  return list.map((x) => ({ ...x, label: AI_TOOL_LABELS[x.tool] ?? x.tool }));
});
