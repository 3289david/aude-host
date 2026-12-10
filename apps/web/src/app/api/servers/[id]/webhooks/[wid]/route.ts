import { db, t, eq, and } from "@aude/db";
import { sendWebhook } from "@aude/core/activity";
import { route, requireServer, notFound } from "@/lib/http";

type P = { id: string; wid: string };

export const POST = route<P>(async (_req, { id, wid }) => {
  await requireServer(id, "settings");
  const w = await db.query.serverWebhooks.findFirst({ where: and(eq(t.serverWebhooks.id, wid), eq(t.serverWebhooks.serverId, id)) });
  if (!w) throw notFound();
  return sendWebhook(w.url, w.secret, { event: "test", serverId: id, data: { message: "Audest Hosting 웹훅 테스트" }, at: new Date().toISOString() });
});

export const DELETE = route<P>(async (_req, { id, wid }) => {
  await requireServer(id, "settings");
  await db.delete(t.serverWebhooks).where(and(eq(t.serverWebhooks.id, wid), eq(t.serverWebhooks.serverId, id)));
  return { ok: true };
});
