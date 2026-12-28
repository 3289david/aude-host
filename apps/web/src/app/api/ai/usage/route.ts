import { aiUsage } from "@aude/core/ai";
import { llmReady } from "@aude/core/llm";
import { route, requireUser } from "@/lib/http";

/** 지난 5시간 AI 사용량 (%) */
export const GET = route(async () => {
  const u = await requireUser();
  return { ...(await aiUsage(u.id)), ready: llmReady() };
});
