import { z } from "zod";
import { listShortLinks, createShortLink, freeLimits } from "@aude/core/freeTools";
import { route, requireUser, body, rateLimit } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  const base = (process.env.MARKETING_URL || process.env.APP_URL || "").replace(/\/$/, "");
  return { list: await listShortLinks(u.id), limit: freeLimits().links, prefix: `${base}/s/` };
});

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`shortlink:${u.id}`, 20, 3600);
  return createShortLink(u.id, await body(req, z.object({ slug: z.string().max(40), target: z.string().max(1000) })));
});
