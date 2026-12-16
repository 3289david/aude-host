import { z } from "zod";
import { alikesOf, backupNow, checkMail, compareSnapshot, inspect, listSnapshots, restoreSnapshot, setWatch, spread, SPREAD_TYPES } from "@aude/core/domainTools";
import { body, rateLimit, requireUser, route } from "@/lib/http";
import { run } from "@/lib/run";

/** DNS 백업 목록. snap 을 주면 되돌릴 때 바뀌는 것 */
export const GET = route<{ id: string }>(async (req, { id }) => { const u = await requireUser(), snap = req.nextUrl.searchParams.get("snap"); return run<unknown>(async () => (snap ? compareSnapshot(id, u, snap) : { list: await listSnapshots(id, u) })); });
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("inspect") }), z.object({ do: z.literal("mail") }), z.object({ do: z.literal("alike") }), z.object({ do: z.literal("backup") }),
  z.object({ do: z.literal("spread"), name: z.string().max(253), type: z.enum(SPREAD_TYPES) }), z.object({ do: z.literal("watch"), on: z.boolean() }), z.object({ do: z.literal("restore"), snap: z.string().max(64) }),
]);
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(), b = await body(req, Act); await rateLimit(`zone-tools:${u.id}`, 60, 600); if (b.do === "alike" || b.do === "watch") await rateLimit(`zone-alike:${u.id}`, 12, 600);
  return (await run<unknown>(async () => { switch (b.do) {
    case "inspect": return inspect(id, u); case "mail": return checkMail(id, u); case "alike": return alikesOf(id, u); case "spread": return spread(id, u, b.name, b.type);
    case "backup": return backupNow(id, u); case "restore": return restoreSnapshot(id, u, b.snap); case "watch": return setWatch(id, u, b.on);
  } })) ?? { ok: true };
});
