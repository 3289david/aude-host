import { ops } from "@aude/core/serverOps";
import { route, requireServer, guardSecretFile } from "@/lib/http";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.read");
  const file = req.nextUrl.searchParams.get("file") ?? "";
  guardSecretFile(a, file);
  return { url: await ops.files.downloadUrl(a.server, file) };
});
