import { z } from "zod";
import { paper, installPaperJar } from "@aude/core/minecraft";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "startup");
  return { versions: (await paper.versions("paper")).slice(0, 60) };
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "startup");
  const b = await body(req, z.object({ version: z.string().regex(/^[\w.\-]+$/), jarName: z.string().regex(/^[\w.\-]+\.jar$/).default("server.jar") }));
  const r = await installPaperJar(a.server, b.version, b.jarName);
  await logActivity({ serverId: id, userId: a.user.id, action: "paper.install", meta: { version: b.version, build: r.build } });
  return r;
});
