import { z } from "zod";
import { route, requireUser, body, rateLimit, bad } from "@/lib/http";
import { workspaces } from "@/lib/ws";
import { assistantTurn, runPending } from "@/lib/assistant";
import type { Actor } from "@/lib/mcp";

const Msg = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) });

/** 대시보드 AI 채팅 한 번 (또는 확인한 일 실행) */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`assistant:${u.id}`, 40, 600);
  const b = await body(req, z.object({
    messages: z.array(Msg).max(40).default([]), serverIds: z.array(z.string().max(60)).max(10).default([]), domainIds: z.array(z.string().max(60)).max(10).default([]),
    confirm: z.object({ tool: z.string().max(40), args: z.record(z.unknown()), summary: z.string().max(300) }).optional(),
  }));
  const { now } = await workspaces(u.id);
  const actor: Actor = { scopes: ["*"], workspaceId: null, serverId: null, name: "대시보드 AI", via: "assistant", space: now.personal ? null : now.id };
  try {
    if (b.confirm) return await runPending(u, actor, b.confirm);
    if (!b.messages.length) throw new Error("메시지를 적어 주세요.");
    return await assistantTurn(u, actor, b);
  } catch (e) { throw bad(e instanceof Error ? e.message : "답하지 못했어요."); }
});
