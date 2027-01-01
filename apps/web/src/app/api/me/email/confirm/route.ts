import { NextResponse } from "next/server";
import { db, t, eq, and, gt } from "@aude/db";
import { sha256 } from "@aude/core/security";
import { sendMail, escapeHtml } from "@aude/core/mail";
import { accountsUrl } from "@aude/core/env";
import { logActivity } from "@aude/core/activity";
import { route } from "@/lib/http";

export const GET = route(async (req) => {
  const back = (q: string) => NextResponse.redirect(accountsUrl(`/account?tab=me&${q}`));
  const [c] = await db.delete(t.emailChanges).where(and(eq(t.emailChanges.tokenHash, sha256(req.nextUrl.searchParams.get("token") ?? "")), gt(t.emailChanges.expiresAt, new Date()))).returning();
  const u = c && await db.query.users.findFirst({ where: eq(t.users.id, c.userId) });
  if (!c || !u || u.deletedAt || (await db.query.users.findFirst({ where: eq(t.users.email, c.newEmail), columns: { id: true } }))) return back("error=email");
  await db.update(t.users).set({ email: c.newEmail, emailVerifiedAt: new Date() }).where(eq(t.users.id, u.id));
  await logActivity({ userId: u.id, action: "email.changed" });
  void sendMail(u.email, "이메일이 바뀌었어요", `Audest 계정의 이메일이 ${escapeHtml(c.newEmail)} 주소로 바뀌었어요. 본인이 바꾼 것이 아니면 대표번호 070-5237-0764 나 고객지원으로 바로 알려 주세요.`, { art: "secure" }).catch(() => undefined);
  return back("email=changed");
});
