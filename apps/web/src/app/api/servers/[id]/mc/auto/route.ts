import { features, restartAutoSetup, ESSENTIALS } from "@aude/core/mcExtras";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, bad } from "@/lib/http";

/** 자동 세팅 상태 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "view");
  const f = await features(id);
  return { auto: f.auto ?? null, korean: f.korean ?? null, essentials: ESSENTIALS };
});

/** 다시 하기 (이미 있는 서버도) */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "plugins");
  if (a.server.category !== "MINECRAFT" || a.server.backend !== "PTERODACTYL") throw bad("마인크래프트 서버만 할 수 있어요.");
  await restartAutoSetup(a.server);
  await logActivity({ serverId: id, userId: a.user.id, action: "mc.auto_setup" });
  return { ok: true };
});
