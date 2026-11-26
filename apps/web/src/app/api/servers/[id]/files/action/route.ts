import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

const S = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mkdir"), root: z.string(), name: z.string().min(1).max(200) }),
  z.object({ action: z.literal("rename"), root: z.string(), from: z.string(), to: z.string().min(1) }),
  z.object({ action: z.literal("copy"), location: z.string() }),
  z.object({ action: z.literal("delete"), root: z.string(), files: z.array(z.string()).min(1) }),
  z.object({ action: z.literal("compress"), root: z.string(), files: z.array(z.string()).min(1) }),
  z.object({ action: z.literal("decompress"), root: z.string(), file: z.string() }),
  z.object({ action: z.literal("pull"), url: z.string().url(), directory: z.string(), filename: z.string().optional() }),
]);

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.write");
  const b = await body(req, S);
  const s = a.server;
  let r: unknown;
  switch (b.action) {
    case "mkdir": r = await ops.files.mkdir(s, b.root, b.name); break;
    case "rename": r = await ops.files.rename(s, b.root, b.from, b.to); break;
    case "copy": r = await ops.files.copy(s, b.location); break;
    case "delete": r = await ops.files.remove(s, b.root, b.files); break;
    case "compress": r = await ops.files.compress(s, b.root, b.files); break;
    case "decompress": r = await ops.files.decompress(s, b.root, b.file); break;
    case "pull":
      if (!/^https:\/\//.test(b.url)) throw bad("https 주소만 허용됩니다.");
      r = await ops.files.pull(s, b.url, b.directory, b.filename); break;
  }
  await logActivity({ serverId: id, userId: a.user.id, action: `file.${b.action}`, meta: b });
  return { ok: true, result: r ?? null };
});
