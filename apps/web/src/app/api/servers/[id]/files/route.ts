import { ops } from "@aude/core/serverOps";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.read");
  const dir = req.nextUrl.searchParams.get("dir") || "/";
  const files = await ops.files.list(a.server, dir);
  return files.sort((x, y) => Number(x.is_file) - Number(y.is_file) || x.name.localeCompare(y.name));
});
