import { adminReviews, type ReviewFilter } from "@aude/core/reviews";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async (req) => {
  await requireAdminArea("content");
  const f = req.nextUrl.searchParams.get("filter");
  return adminReviews((["pending", "public", "hidden"].includes(f ?? "") ? f : "pending") as ReviewFilter);
});
