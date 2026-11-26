import { aiUsage } from "@aude/core/ai";
import { route, requireUser } from "@/lib/http";

/** 지난 5시간 AI 사용량 (%) */
export const GET = route(async () => {
  const u = await requireUser();
  return aiUsage(u.id);
});
