import { route, requireUser, rateLimit, bad } from "@/lib/http";
import { sendVerifyEmail } from "@/lib/auth";

export const POST = route(async () => {
  const u = await requireUser();
  if (u.emailVerifiedAt) throw bad("이미 인증된 계정이에요.");
  await rateLimit(`resend:${u.id}`, 3, 3600);
  await sendVerifyEmail(u);
  return { ok: true };
});
