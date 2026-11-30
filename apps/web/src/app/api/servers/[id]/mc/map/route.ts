import { z } from "zod";
import { features, setFeatures, enableMap, disableMap } from "@aude/core/mcExtras";
import { logActivity } from "@aude/core/activity";
import { appUrl } from "@aude/core";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "view");
  const m = (await features(id)).map ?? null;
  return { map: m, url: m ? appUrl(`/map/${m.slug}`) : null };
});

/** 켜기 */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "plugins");
  try {
    const m = await enableMap(a.server);
    await logActivity({ serverId: id, userId: a.user.id, action: "mc.map_on" });
    return { map: m, url: appUrl(`/map/${m.slug}`) };
  } catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
});

/** 공개 여부 */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  await requireServer(id, "settings");
  const b = await body(req, z.object({ public: z.boolean() }));
  const m = (await features(id)).map;
  if (!m) throw bad("지도가 꺼져 있어요.");
  await setFeatures(id, { map: { ...m, public: b.public } });
  return { ok: true };
});

export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "plugins");
  await disableMap(a.server);
  await logActivity({ serverId: id, userId: a.user.id, action: "mc.map_off" });
  return { ok: true };
});
