import { z } from "zod";
import { setShowcase, SHOWCASE_TAGS } from "@aude/core/showcase";
import { route, requireServer, body } from "@/lib/http";

/** 서버 둘러보기에 올리기: 지금 설정 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "view");
  const sc = a.server.features.showcase;
  return { on: !!sc?.on, description: sc?.description ?? "", tags: sc?.tags ?? [], allTags: SHOWCASE_TAGS, statusPublic: a.server.statusPublic };
});

export const PUT = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const b = await body(req, z.object({ on: z.boolean(), description: z.string().max(200), tags: z.array(z.string().max(20)).max(10) }));
  return setShowcase(a.server, b);
});
