import { myReferrals } from "@aude/core/referral";
import { route, requireUser } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  const d = await myReferrals(u.id);
  const base = (process.env.MARKETING_URL || process.env.APP_URL || "").replace(/\/$/, "");
  return { ...d, link: `${base}/r/${d.code}` };
});
