import { z } from "zod";
import { route, requireUser, body, rateLimit, bad } from "@/lib/http";
import { workspaces } from "@/lib/ws";
import { assistantTurn, runPending, runDirect } from "@/lib/assistant";
import type { Actor } from "@/lib/mcp";

const Msg = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) });

/** 대시보드 AI 채팅 한 번 (또는 확인한 일 실행) */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`assistant:${u.id}`, 40, 600);
  const b = await body(req, z.object({
    messages: z.array(Msg).max(40).default([]), serverId: z.string().max(60).nullish(), domainId: z.string().max(60).nullish(),
    confirm: z.object({ tool: z.string().max(40), args: z.record(z.unknown()), summary: z.string().max(300) }).optional(),
    /** 슬래시 명령 · 빠른 버튼: AI 없이 바로 (대시보드 버튼을 누른 것과 같다) */
    run: z.object({ tool: z.string().max(40), args: z.record(z.unknown()) }).optional(),
  }));
  const { now } = await workspaces(u.id);
  const actor: Actor = { scopes: ["*"], workspaceId: null, serverId: null, name: "대시보드 AI", via: "assistant", space: now.personal ? null : now.id };
  try {
    if (b.confirm) return await runPending(u, actor, b.confirm);
    if (b.run) return await runDirect(u, actor, b.run.tool, b.run.args);
    if (!b.messages.length) throw new Error("메시지를 적어 주세요.");
    return await assistantTurn(u, actor, b);
  } catch (e) { throw bad(e instanceof Error ? e.message : "답하지 못했어요."); }
});
