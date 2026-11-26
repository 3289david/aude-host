import { route, notFound } from "@/lib/http";
import { publicStatus } from "@/lib/status";

/** 공개 상태 페이지 데이터 */
export const GET = route<{ slug: string }>(async (_req, { slug }) => {
  const r = await publicStatus(slug);
  if (!r) throw notFound();
  return r;
});
