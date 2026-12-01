import { agentConfig } from "@aude/core/shield";
import { route } from "@/lib/http";
import { agentOf } from "../auth";

/** 에이전트가 15초마다 가져가는 정책 */
export const GET = route(async (req) => {
  const g = await agentOf(req);
  return agentConfig(g.id);
});
