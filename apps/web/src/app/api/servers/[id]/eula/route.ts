import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { acceptEula } from "@aude/core/mcEula";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

/** 마인크래프트 EULA 동의. start 를 함께 보내면 동의한 뒤 바로 켠다 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "power");
  if (a.server.category !== "MINECRAFT") throw bad("마인크래프트 서버가 아니에요.");
  const b = await body(req, z.object({ agree: z.literal(true), start: z.boolean().optional() }));
  if (!b.agree) throw bad("동의가 필요해요.");
  await acceptEula(a.server, a.user.id);
  if (b.start) { await ops.power(a.server, "start"); await logActivity({ serverId: id, userId: a.user.id, action: "power.start" }); }
  return { ok: true };
});
