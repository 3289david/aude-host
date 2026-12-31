import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, guardSecretFile } from "@/lib/http";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.read");
  const file = req.nextUrl.searchParams.get("file") ?? "";
  guardSecretFile(a, file);
  return { content: await ops.files.read(a.server, file) };
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.write");
  const b = await body(req, z.object({ file: z.string().min(1).max(500), content: z.string().max(5_000_000) }));
  await ops.files.write(a.server, b.file, b.content);
  await logActivity({ serverId: id, userId: a.user.id, action: "file.write", meta: { file: b.file } });
  return { ok: true };
});
