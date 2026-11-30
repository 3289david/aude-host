import { z } from "zod";
import { features, joinLink, resetJoinLink } from "@aude/core/mcExtras";
import { appUrl } from "@aude/core";
import { route, requireServer, body } from "@/lib/http";

const out = (j: { token: string; on: boolean } | undefined) => ({ join: j ?? null, url: j ? appUrl(`/join/${j.token}`) : null });

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "players");
  return out((await features(id)).join);
});

/** 켜기/끄기 · 새 링크 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "players");
  const b = await body(req, z.object({ on: z.boolean().optional(), reset: z.boolean().optional() }));
  if (b.reset) return out(await resetJoinLink(a.server));
  return out(await joinLink(a.server, b.on ?? true));
});
