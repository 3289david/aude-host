import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { sendMail, buttonWithLink } from "@aude/core/mail";
import { accountsUrl } from "@aude/core/env";
import { route, body, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";
import { issueEmailToken } from "@/lib/auth";
import { requireCaptcha } from "@/lib/captcha";

/** 비밀번호 없이 메일 링크로 로그인. 가입한 이메일인지는 알려 주지 않는다 */
export const POST = route(async (req) => {
  await rateLimit(`magic:${await clientIp()}`, 10, 3600);
  const b = await body(req, z.object({ email: z.string().email().max(200), next: z.string().max(3000).optional(), altcha: z.string().max(8000).optional() }));
  await requireCaptcha(b.altcha);
  const email = b.email.toLowerCase().trim();
  await rateLimit(`magic-email:${email}`, 5, 3600);
  const u = await db.query.users.findFirst({ where: eq(t.users.email, email) });
  if (u && !u.banned && !u.deletedAt) {
    const token = await issueEmailToken(u.id, "MAGIC");
    void sendMail(u.email, "로그인 링크", `아래 버튼을 누르면 로그인해요. 10분 동안 한 번만 쓸 수 있어요. 요청한 적이 없다면 이 메일은 무시해도 돼요.${buttonWithLink(accountsUrl(`/login/link?token=${token}${b.next ? `&next=${encodeURIComponent(b.next)}` : ""}`), "로그인하기")}`, { art: "secure" }).catch((e) => console.error("[magic]", e));
  }
  return { ok: true };
});
