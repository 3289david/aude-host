import type { NextRequest } from "next/server";
import { gatewayByToken } from "@aude/core/shield";
import { HttpError } from "@/lib/http";

/** 에이전트 토큰 (Authorization: Bearer ags_...) */
export async function agentOf(req: NextRequest) {
  const tok = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const g = await gatewayByToken(tok);
  if (!g || !g.enabled) throw new HttpError(401, "에이전트 토큰이 올바르지 않아요.");
  return g;
}
