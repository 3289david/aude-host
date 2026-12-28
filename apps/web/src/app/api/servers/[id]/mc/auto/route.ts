import { z } from "zod";
import { features, restartAutoSetup, ESSENTIALS, AUTO_ITEMS } from "@aude/core/mcExtras";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

export const maxDuration = 120;

/** 자동 세팅 상태 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "view");
  const f = await features(id);
  return { auto: f.auto ?? null, korean: f.korean ?? null, essentials: ESSENTIALS, items: AUTO_ITEMS.map(({ id: k, name, why, port }) => ({ id: k, name, why, port: !!port })) };
});

/** 고른 것으로 시작 (items 를 안 주면 지난번과 같게, 처음이면 전부) */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "plugins");
  if (a.server.category !== "MINECRAFT" || a.server.backend !== "PTERODACTYL") throw bad("마인크래프트 서버만 할 수 있어요.");
  const b = req.headers.get("content-type")?.includes("json") ? await body(req, z.object({ items: z.array(z.string().max(40)).max(20).optional() })) : {};
  const known = new Set(AUTO_ITEMS.map((x) => x.id));
  const r = await restartAutoSetup(a.server, b.items?.filter((x) => known.has(x)));
  await logActivity({ serverId: id, userId: a.user.id, action: "mc.auto_setup", meta: { items: b.items } });
  return { ok: true, waiting: !r, installed: r?.installed ?? [], failed: r?.failed ?? [] };
});
