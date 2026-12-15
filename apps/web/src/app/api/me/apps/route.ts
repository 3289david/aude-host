import { z } from "zod";
import { connectedApps, disconnectApp, SCOPE_KO } from "@aude/core/identity";
import { logActivity } from "@aude/core/activity";
import { route, requireUser, body } from "@/lib/http";

/** Audest 로 로그인한 서비스 */
export const GET = route(async () => {
  const u = await requireUser();
  return (await connectedApps(u.id)).map((a) => ({ ...a, scopes: a.scopes.map((s) => SCOPE_KO[s] ?? s) }));
});
export const DELETE = route(async (req) => {
  const u = await requireUser();
  const { id } = await body(req, z.object({ id: z.string() }));
  await disconnectApp(u.id, id);
  await logActivity({ userId: u.id, action: "app.disconnected", meta: { id } });
  return { ok: true };
});
