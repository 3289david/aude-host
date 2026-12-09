import { z } from "zod";
import { publicReviews, saveReview, myReview, canReview, deleteMyReview } from "@aude/core/reviews";
import { route, requireUser, body, rateLimit } from "@/lib/http";
import { getUser } from "@/lib/session";

/** 공개 후기 + (로그인했으면) 내 후기 */
export const GET = route(async () => {
  const u = await getUser().catch(() => null);
  return { reviews: await publicReviews({ limit: 30 }), mine: u ? await myReview(u.id) : null, canWrite: u ? await canReview(u.id) : false };
});

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`review:${u.id}`, 10, 3600);
  const b = await body(req, z.object({
    rating: z.number().int().min(1).max(5), body: z.string().max(300),
    label: z.string().max(30).optional(), story: z.string().max(1500).optional(),
  }));
  await saveReview(u.id, b);
  return { ok: true };
});

export const DELETE = route(async () => {
  const u = await requireUser();
  await deleteMyReview(u.id);
  return { ok: true };
});
