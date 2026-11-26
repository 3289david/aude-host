import { z } from "zod";
import { getChat, sendChat, requestHuman, closeChat } from "@aude/core/supportChat";
import { route, requireUser, body, rateLimit } from "@/lib/http";

/** 지금 진행 중인 상담 채팅 */
export const GET = route(async () => {
  const u = await requireUser();
  return getChat(u.id);
});

/** 메시지 보내기 / 상담원 연결 / 상담 종료 */
export const POST = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ message: z.string().trim().min(1).max(2000).optional(), action: z.enum(["human", "close"]).optional() }));
  if (b.action === "close") { await closeChat(u.id); return getChat(u.id); }
  if (b.action === "human") { await rateLimit(`support-human:${u.id}`, 5, 3600); return requestHuman(u); }
  if (!b.message) return getChat(u.id);
  await rateLimit(`support-chat:${u.id}`, 30, 600);
  return sendChat(u, b.message);
});
