import { z } from "zod";
import { db, t } from "@aude/db";
import { notify } from "@aude/core/discord";
import { sendMail, escapeHtml } from "@aude/core/mail";
import { route, body, rateLimit } from "@/lib/http";
import { clientIp, getUser } from "@/lib/session";
import { requireCaptcha } from "@/lib/captcha";

/** 기업 도입 문의 */
export const POST = route(async (req) => {
  await rateLimit(`biz:${await clientIp()}`, 5, 3600);
  const b = await body(req, z.object({ company: z.string().trim().min(2).max(80), name: z.string().trim().min(2).max(40), email: z.string().email().max(200), phone: z.string().max(30).optional(), message: z.string().trim().min(5).max(2000), altcha: z.string().max(8000).optional() }));
  await requireCaptcha(b.altcha);
  const { altcha: _a, ...v } = b;
  await db.insert(t.businessInquiries).values({ ...v, userId: (await getUser())?.id ?? null });
  void notify("admin", "기업 도입 문의", `${v.company} · ${v.name}\n${v.email}${v.phone ? ` · ${v.phone}` : ""}\n\n${v.message.slice(0, 1500)}`);
  void sendMail(v.email, "도입 문의를 받았어요", `${escapeHtml(v.name)}님, ${escapeHtml(v.company)}의 문의를 잘 받았어요. 내용을 확인한 뒤 이 이메일로 답해 드릴게요.`, { art: "mail" }).catch(() => undefined);
  return { ok: true };
});
