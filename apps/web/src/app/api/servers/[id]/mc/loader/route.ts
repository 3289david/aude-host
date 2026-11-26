import { db, t, eq } from "@aude/db";
import { detectLoader } from "@aude/core/minecraft";
import { route, requireServer } from "@/lib/http";

export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "view");
  const loader = await detectLoader(a.server);
  await db.update(t.servers).set({ mcLoader: loader }).where(eq(t.servers.id, id));
  return { loader };
});
