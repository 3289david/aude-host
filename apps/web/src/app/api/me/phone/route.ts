import { z } from "zod";
import { completePhoneVerification } from "@aude/core/phone";
import { route, requireUser, body, rateLimit } from "@/lib/http";

export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`phone:${u.id}`, 5, 3600);
  const b = await body(req, z.object({ impUid: z.string().min(5).max(100), purpose: z.enum(["signup", "payment"]).default("payment") }));
  return completePhoneVerification(u.id, b.impUid, b.purpose);
});
