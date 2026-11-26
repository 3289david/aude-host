import { ops } from "@aude/core/serverOps";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.read");
  return { url: await ops.files.downloadUrl(a.server, req.nextUrl.searchParams.get("file") ?? "") };
});
