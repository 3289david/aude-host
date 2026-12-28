import { z } from "zod";
import { db, t, eq, and, desc, sql } from "@aude/db";
import { startAiChat, aiChatState, AI_TOOL_LABELS, SERVER_AI_TIER } from "@aude/core/ai";
import { route, requireServer, body, rateLimit, notFound } from "@/lib/http";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "ai");
  const chatId = req.nextUrl.searchParams.get("chatId");
  if (chatId) {
    // 상태를 먼저 읽는다: 나중에 읽으면 마지막 답이 빠진 기록에 "끝남" 이 붙을 수 있다
    const st = { ...aiChatState(chatId) };
    const c = await db.query.aiChats.findFirst({ where: and(eq(t.aiChats.id, chatId), eq(t.aiChats.userId, a.user.id), eq(t.aiChats.serverId, id)) });
    if (!c) throw notFound();
    const used = new Set((c.messages as { tool_calls?: { function: { name: string } }[] }[]).flatMap((m) => m.tool_calls?.map((x) => x.function.name) ?? []));
    return { id: c.id, messages: (c.messages as Record<string, unknown>[]).map(({ reasoning_details: _, ...m }) => m), running: st.running, error: st.error, labels: Object.fromEntries([...used].map((n) => [n, AI_TOOL_LABELS[n] ?? n])) };
  }
  return db.select({ id: t.aiChats.id, model: t.aiChats.model, updatedAt: t.aiChats.updatedAt, title: sql<string | null>`left(${t.aiChats.messages}->0->>'content', 60)` }).from(t.aiChats).where(and(eq(t.aiChats.serverId, id), eq(t.aiChats.userId, a.user.id), sql`jsonb_array_length(${t.aiChats.messages}) > 0`)).orderBy(desc(t.aiChats.updatedAt)).limit(20);
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "ai");
  await rateLimit(`ai:${a.user.id}`, 30, 600);
  const b = await body(req, z.object({ message: z.string().min(1).max(4000), chatId: z.string().optional() }));
  return startAiChat({ serverId: id, userId: a.user.id, role: a.role, chatId: b.chatId, tier: SERVER_AI_TIER, message: b.message });
});
