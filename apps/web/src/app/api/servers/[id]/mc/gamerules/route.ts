import { z } from "zod";
import { GAMERULES, readGamerules, setGamerule } from "@aude/core/mcExtras";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

/** 게임 규칙 스위치: 지금 값 (서버가 꺼져 있으면 null) */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "settings");
  if (a.server.category !== "MINECRAFT") throw bad("마인크래프트 서버만 쓸 수 있어요.");
  return { rules: GAMERULES, values: await readGamerules(a.server) };
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const b = await body(req, z.object({ key: z.string().max(40), on: z.union([z.boolean(), z.number().int()]) }));
  const r = await setGamerule(a.server, b.key, b.on);
  await logActivity({ serverId: id, userId: a.user.id, action: "mc.gamerule", meta: b });
  return { ok: true, ...r };
});
