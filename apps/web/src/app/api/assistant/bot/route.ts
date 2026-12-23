// 디스코드 봇이 부르는 AI 채팅: 대시보드 AI 와 같은 도구로 결제 · 서버 · 도메인 · 설정을 다 한다.
// 봇만 아는 비밀 값으로 부르고, 디스코드 계정과 연동한 회원으로 일한다. 바꾸는 일은 봇이 버튼으로 확인을 받는다.
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { botSecret } from "@aude/core/discord";
import { channelOff } from "@aude/core/phoneIvr";
import { route, body, rateLimit, bad, forbidden } from "@/lib/http";
import { assistantTurn, runPending } from "@/lib/assistant";
import type { Actor } from "@/lib/mcp";

const Msg = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) });
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const POST = route(async (req) => {
  const secret = botSecret(), got = req.headers.get("x-aude-bot") ?? "";
  if (!secret || !same(got, secret)) throw forbidden("권한이 없어요.");
  const b = await body(req, z.object({
    discordId: z.string().max(40), messages: z.array(Msg).max(40).default([]),
    confirm: z.object({ tool: z.string().max(40), args: z.record(z.unknown()), summary: z.string().max(300) }).optional(),
  }));
  const u = await db.query.users.findFirst({ where: eq(t.users.discordId, b.discordId) });
  if (!u) return { reply: "먼저 웹 계정과 디스코드를 연동해 주세요.", link: true };
  if (u.banned || u.deletedAt) throw forbidden("이용할 수 없는 계정이에요.");
  const off = await channelOff(u.id, "discord");
  if (off) return { reply: off };
  await rateLimit(`assistant-dc:${u.id}`, 30, 600);
  const actor: Actor = { scopes: ["*"], workspaceId: null, serverId: null, name: "디스코드 AI", via: "assistant", space: null };
  try {
    if (b.confirm) return await runPending(u, actor, b.confirm);
    if (!b.messages.length) throw new Error("메시지를 적어 주세요.");
    return await assistantTurn(u, actor, { messages: b.messages });
  } catch (e) { throw bad(e instanceof Error ? e.message : "답하지 못했어요."); }
});
