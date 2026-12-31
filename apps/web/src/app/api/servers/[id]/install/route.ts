import { healInstall } from "@aude/core/install";
import { route, requireServer } from "@/lib/http";

/** 설치가 끝났는지. 실패했으면 여기서 다시 설치를 시작한다 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "view");
  return { state: await healInstall(a.server) };
});
