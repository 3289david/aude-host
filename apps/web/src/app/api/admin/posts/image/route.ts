import { z } from "zod";
import { db, t } from "@aude/db";
import { route, requireAdminArea, body, rateLimit } from "@/lib/http";

/** 글에 넣을 사진. 브라우저에서 webp · jpg 로 줄여서 보낸다 */
export const POST = route(async (req) => {
  const admin = await requireAdminArea("content");
  await rateLimit(`post-img:${admin.id}`, 120, 3600);
  const b = await body(req, z.object({ data: z.string().max(3_000_000, "사진이 너무 커요.").regex(/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/, "사진 파일만 올릴 수 있어요.") }));
  const [, mime, data] = /^data:([^;]+);base64,(.+)$/.exec(b.data)!;
  const [row] = await db.insert(t.postImages).values({ mime: mime!, data: data!, createdBy: admin.id }).returning({ id: t.postImages.id });
  return { url: `/api/posts/img/${row!.id}` };
});
