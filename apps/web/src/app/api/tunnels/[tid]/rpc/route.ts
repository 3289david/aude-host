import { z } from "zod";
import { tunnelRpc } from "@aude/core/tunnels";
import { route, requireUser, body, rateLimit } from "@/lib/http";

/** 웹 관리창 작업 (파일 · 백업 · 설정 · 전원 등): 앱에 시킨다 */
export const POST = route<{ tid: string }>(async (req, { tid }) => {
  const u = await requireUser();
  await rateLimit(`tunnel:rpc:${u.id}`, 120, 60);
  const b = await body(req, z.object({ op: z.string().max(40), args: z.record(z.unknown()).optional() }));
  return { result: await tunnelRpc(u.id, tid, b.op, b.args ?? {}) };
});
