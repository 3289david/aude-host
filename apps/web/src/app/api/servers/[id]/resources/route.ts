import { ops } from "@aude/core/serverOps";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "view");
  return ops.resources(a.server);
});
