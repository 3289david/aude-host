import { z } from "zod";
import { setPaused } from "@aude/core/maintenance";
import { route, requireServer, body } from "@/lib/http";

/** 일시정지: 서버를 끄고 저절로 켜지지 않게 한다. 풀면 다시 켠다 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "power");
  const { paused } = await body(req, z.object({ paused: z.boolean() }));
  await setPaused(a.server, paused, a.user.id);
  return { ok: true };
});
