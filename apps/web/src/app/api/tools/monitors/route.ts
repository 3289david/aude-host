import { z } from "zod";
import { listMonitors, createMonitor, freeLimits } from "@aude/core/freeTools";
import { route, requireUser, body, rateLimit } from "@/lib/http";

const MonitorSchema = z.object({
  name: z.string().max(40), kind: z.enum(["http", "tcp"]), target: z.string().max(300),
  discordWebhook: z.string().max(300).nullable().optional(), emailAlert: z.boolean().optional(),
});

export const GET = route(async () => {
  const u = await requireUser();
  return { list: await listMonitors(u.id), limit: freeLimits().monitors };
});

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`monitor:${u.id}`, 20, 3600);
  return createMonitor(u.id, await body(req, MonitorSchema));
});
