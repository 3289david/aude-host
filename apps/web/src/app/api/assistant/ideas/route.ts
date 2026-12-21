import { route, requireUser, rateLimit } from "@/lib/http";
import { workspaces } from "@/lib/ws";
import { startIdeas } from "@/lib/assistant";

/** 홈 채팅의 첫 제안 (AI 가 고른다) */
export const GET = route(async () => {
  const u = await requireUser();
  await rateLimit(`assistant-ideas:${u.id}`, 30, 3600);
  const { now } = await workspaces(u.id);
  return { ideas: await startIdeas(u, now.personal ? null : now.id).catch(() => []) };
});
