import { z } from "zod";
import { quote, validateCoupon } from "@aude/core/billing";
import { route, requireUser, body } from "@/lib/http";

export const POST = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ code: z.string(), type: z.enum(["NEW_SERVER", "RENEWAL", "UPGRADE", "AI_CREDIT", "POINT_CHARGE", "POOL", "POOL_RENEWAL", "POOL_UPGRADE"]), payload: z.record(z.any()) }));
  const amount = await quote(u.id, b.type, b.payload);
  const v = await validateCoupon(u.id, b.code, b.type, amount);
  return { amount, discount: v.discount, total: amount - v.discount };
});
