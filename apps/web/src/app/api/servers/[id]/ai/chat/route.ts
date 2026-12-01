import { z } from "zod";
import { db, t, eq, and, desc, sql } from "@aude/db";
import { aiChatTurn, SERVER_AI_TIER } from "@aude/core/ai";
import { route, requireServer, body, rateLimit } from "@/lib/http";

export const maxDuration = 120;

export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "ai");
  const chatId = req.nextUrl.searchParams.get("chatId");
  if (chatId) return db.query.aiChats.findFirst({ where: and(eq(t.aiChats.id, chatId), eq(t.aiChats.userId, a.user.id), eq(t.aiChats.serverId, id)) });
  return db.select({ id: t.aiChats.id, model: t.aiChats.model, updatedAt: t.aiChats.updatedAt, title: sql<string | null>`left(${t.aiChats.messages}->0->>'content', 60)` }).from(t.aiChats).where(and(eq(t.aiChats.serverId, id), eq(t.aiChats.userId, a.user.id), sql`jsonb_array_length(${t.aiChats.messages}) > 0`)).orderBy(desc(t.aiChats.updatedAt)).limit(20);
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "ai");
  await rateLimit(`ai:${a.user.id}`, 30, 600);
  const b = await body(req, z.object({ message: z.string().min(1).max(4000), chatId: z.string().optional() }));
  return aiChatTurn({ serverId: id, userId: a.user.id, role: a.role, chatId: b.chatId, tier: SERVER_AI_TIER, message: b.message });
});
