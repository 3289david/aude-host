import type { NextRequest } from "next/server";
import { db, t, eq, and } from "@aude/db";
import { requireServer } from "@/lib/http";

export const dynamic = "force-dynamic";

/** 배포 로그 실시간 스트리밍 (Server-Sent Events) */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string; did: string }> }) {
  const { id, did } = await ctx.params;
  try { await requireServer(id, "deploy"); } catch { return new Response("forbidden", { status: 403 }); }
  const enc = new TextEncoder();
  let sent = 0;
  const stream = new ReadableStream({
    async start(controller) {
      for (let i = 0; i < 900; i++) {
        if (req.signal.aborted) break;
        const d = await db.query.deployments.findFirst({ where: and(eq(t.deployments.id, did), eq(t.deployments.serverId, id)) });
        if (!d) break;
        if (d.log.length > sent) {
          controller.enqueue(enc.encode(`data: ${JSON.stringify({ chunk: d.log.slice(sent) })}\n\n`));
          sent = d.log.length;
        }
        if (!["QUEUED", "RUNNING"].includes(d.status)) {
          controller.enqueue(enc.encode(`event: done\ndata: ${JSON.stringify({ status: d.status })}\n\n`));
          break;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}
