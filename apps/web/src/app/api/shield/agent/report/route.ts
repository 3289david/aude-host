import { z } from "zod";
import { recordReport } from "@aude/core/shield";
import { route, body } from "@/lib/http";
import { agentOf } from "../auth";

const num = z.number().finite().min(0).max(1e13);
const S = z.object({
  version: z.string().max(20).optional(),
  stats: z.object({ ppsIn: num, ppsOut: num, bpsIn: num, bpsOut: num, conns: num, cpu: num, memPct: num, bans: num }),
  events: z.array(z.object({ serverId: z.string().max(64).optional(), kind: z.string().max(40), ip: z.string().max(64).optional(), count: z.number().int().min(1).max(1e9).optional(), detail: z.unknown().optional() })).max(1000).optional(),
  bans: z.array(z.object({ serverId: z.string().max(64).optional(), ip: z.string().max(64), minutes: z.number().int().min(1).max(1440), reason: z.string().max(200) })).max(500).optional(),
});

/** 에이전트 보고: 상태 · 차단 기록 · 자동 차단 */
export const POST = route(async (req) => {
  const g = await agentOf(req);
  await recordReport(g.id, await body(req, S));
  return { ok: true };
});
