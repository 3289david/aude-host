import { z } from "zod";
import { cacheOf, crawlersOf, hstsOf, purgeFolders, setCrawlers, setHsts, setNoTrain, setPorts, setSpeed, setTiered, speedOf, startSpeedTest } from "@aude/core/domainSpeed";
import { bad, body, rateLimit, requireUser, route } from "@/lib/http";
import { run } from "@/lib/run";

/** 캐시 · 속도 · 크롤러 · HSTS 의 지금 상태 */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(), s = req.nextUrl.searchParams.get("s");
  return run<unknown>(async () => { if (s === "cache") return cacheOf(id, u); if (s === "speed") return speedOf(id, u); if (s === "crawlers") return crawlersOf(id, u); if (s === "hsts") return hstsOf(id, u); throw bad("찾지 못했어요."); });
});
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("tiered"), on: z.boolean() }), z.object({ do: z.literal("purge"), folders: z.array(z.string().max(500)).min(1).max(30) }),
  z.object({ do: z.literal("speed"), key: z.enum(["speed_brain", "fonts", "origin_h2"]), on: z.boolean() }), z.object({ do: z.literal("test") }),
  z.object({ do: z.literal("crawlers"), ids: z.array(z.string().max(30)).max(50) }), z.object({ do: z.literal("noTrain"), on: z.boolean() }),
  z.object({ do: z.literal("hsts"), on: z.boolean(), days: z.number().int(), subs: z.boolean() }), z.object({ do: z.literal("ports"), list: z.array(z.object({ host: z.string().max(253), port: z.number().int() })).max(10) }),
]);
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(), b = await body(req, Act); await rateLimit(`zone-speed:${u.id}`, 120, 600); if (b.do === "test") { await rateLimit(`zone-test:${u.id}`, 5, 3600); await rateLimit(`zone-test-z:${id}`, 10, 86_400); }
  return (await run<unknown>(async () => { switch (b.do) {
    case "tiered": return setTiered(id, u, b.on); case "purge": return purgeFolders(id, u, b.folders); case "speed": return setSpeed(id, u, b.key, b.on); case "test": return startSpeedTest(id, u);
    case "crawlers": return setCrawlers(id, u, b.ids); case "noTrain": return setNoTrain(id, u, b.on); case "hsts": return setHsts(id, u, b); case "ports": return setPorts(id, u, b.list);
  } })) ?? { ok: true };
});
