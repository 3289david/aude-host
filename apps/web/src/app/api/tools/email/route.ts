import { z } from "zod";
import { listEmailAliases, createEmailAlias, freeLimits } from "@aude/core/freeTools";
import { subdomainBases } from "@aude/core/cloudflare";
import { route, requireUser, body, rateLimit } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  return { list: await listEmailAliases(u.id), bases: subdomainBases(), limit: freeLimits().emails, ready: !!(process.env.CF_ACCOUNT_ID && process.env.CF_API_TOKEN) };
});

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`email-alias:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ local: z.string().max(40), base: z.string().max(60), destination: z.string().email().max(200) }));
  return createEmailAlias(u.id, b);
});
