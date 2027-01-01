import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { randomToken, sha256, verifyPassword } from "@aude/core/security";
import { sendMail, buttonWithLink } from "@aude/core/mail";
import { accountsUrl } from "@aude/core/env";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";
import { currentSession } from "@/lib/session";

/** 이메일 바꾸기: 새 주소로 온 메일의 버튼을 눌러야 바뀐다 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`email-change:${u.id}`, 5, 3600);
  const b = await body(req, z.object({ email: z.string().email().max(200), password: z.string().max(200).optional() }));
  const email = b.email.toLowerCase().trim();
  if (email === u.email) throw bad("지금 쓰는 이메일과 같아요.");
  if (u.passwordHash ? !verifyPassword(b.password ?? "", u.passwordHash) : Date.now() - ((await currentSession())?.createdAt.getTime() ?? 0) > 15 * 60_000)
    throw bad(u.passwordHash ? "비밀번호가 맞지 않아요." : "본인 확인을 위해 로그아웃한 뒤 다시 로그인하고 바로 바꿔 주세요.");
  if (await db.query.users.findFirst({ where: eq(t.users.email, email), columns: { id: true } })) throw bad("이미 쓰고 있는 이메일이에요.");
  const token = randomToken(32);
  await db.delete(t.emailChanges).where(eq(t.emailChanges.userId, u.id));
  await db.insert(t.emailChanges).values({ tokenHash: sha256(token), userId: u.id, newEmail: email, expiresAt: new Date(Date.now() + 3600_000) });
  await sendMail(email, "이메일 바꾸기", `Audest 계정의 이메일을 이 주소로 바꾸려면 1시간 안에 버튼을 눌러 주세요. 요청한 적이 없다면 무시해도 돼요.${buttonWithLink(accountsUrl(`/api/me/email/confirm?token=${token}`), "이 주소로 바꾸기")}`, { art: "secure" });
  return { ok: true };
});
