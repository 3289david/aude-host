import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { randomToken } from "@aude/core/security";
import { assertPublicUrl } from "@aude/core/netGuard";
import { route, requireServer, body } from "@/lib/http";

const EVENTS = ["*", "power.start", "power.stop", "power.restart", "power.kill", "server.crashed", "server.auto_restarted", "power.warning", "health.down", "health.recovered", "backup.create", "deploy.success", "deploy.failed", "server.expired", "server.renewed"];

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "settings");
  return { webhooks: await db.select().from(t.serverWebhooks).where(eq(t.serverWebhooks.serverId, id)), events: EVENTS };
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  await requireServer(id, "settings");
  const b = await body(req, z.object({ url: z.string().url().startsWith("https://"), events: z.array(z.string()).min(1) }));
  await assertPublicUrl(b.url);
  const [w] = await db.insert(t.serverWebhooks).values({ serverId: id, url: b.url, events: b.events, secret: randomToken(24) }).returning();
  return w;
});
