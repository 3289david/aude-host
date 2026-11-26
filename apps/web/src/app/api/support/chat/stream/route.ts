import { z } from "zod";
import { sendChat } from "@aude/core/supportChat";
import { route, requireUser, body, rateLimit } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * 메시지 보내고 AI 답을 실시간으로 받기 (Server-Sent Events)
 * event: delta  data: {"text": "..."}   ← 답 조각
 * event: done   data: <채팅 전체>        ← 저장 끝난 최종 상태
 * event: error  data: {"error": "..."}
 */
export const POST = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ message: z.string().trim().min(1).max(2000) }));
  await rateLimit(`support-chat:${u.id}`, 30, 600);

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(c) {
      const send = (event: string, data: unknown) => { try { c.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { /* 연결 끊김 */ } };
      try {
        const chat = await sendChat(u, b.message, (text) => send("delta", { text }));
        send("done", chat);
      } catch (e) {
        send("error", { error: e instanceof Error ? e.message : "오류가 났어요." });
      } finally { try { c.close(); } catch { /* 이미 닫힘 */ } }
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
});
