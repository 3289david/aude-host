import { z } from "zod";
import { tunnelConsole, tunnelCommand } from "@aude/core/tunnels";
import { route, requireUser, body, rateLimit } from "@/lib/http";

/** 웹 관리창: 상태 · 새 로그 줄 */
export const GET = route<{ tid: string }>(async (req, { tid }) => {
  const u = await requireUser();
  return tunnelConsole(u.id, tid, Number(req.nextUrl.searchParams.get("after") ?? 0));
});

/** 웹 관리창: 명령어 보내기 */
export const POST = route<{ tid: string }>(async (req, { tid }) => {
  const u = await requireUser();
  await rateLimit(`tunnel:cmd:${u.id}`, 60, 60);
  const b = await body(req, z.object({ command: z.string().trim().min(1).max(1000) }));
  return { out: await tunnelCommand(u.id, tid, b.command.replace(/^\//, "")) };
});
