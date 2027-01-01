import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { randomToken, sha256 } from "@aude/core/security";
import { sendMail, button, facts, escapeHtml } from "@aude/core/mail";
import { appUrl } from "@aude/core/env";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "view");
  const members = await db.select({ id: t.serverMembers.id, role: t.serverMembers.role, userId: t.users.id, name: t.users.name, email: t.users.email })
    .from(t.serverMembers).innerJoin(t.users, eq(t.users.id, t.serverMembers.userId)).where(eq(t.serverMembers.serverId, id));
  const invites = await db.select({ id: t.serverInvites.id, email: t.serverInvites.email, role: t.serverInvites.role, expiresAt: t.serverInvites.expiresAt }).from(t.serverInvites).where(eq(t.serverInvites.serverId, id));
  return { members, invites };
});

const ROLE_KO = { ADMIN: "관리자", MODERATOR: "운영자", DEVELOPER: "개발자", VIEWER: "보기만" };

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "members");
  const b = await body(req, z.object({ email: z.string().email(), role: z.enum(["ADMIN", "MODERATOR", "DEVELOPER", "VIEWER"]) }));
  if (b.role === "ADMIN" && a.role !== "OWNER") throw bad("관리자 역할은 소유자만 부여할 수 있어요.");
  const token = randomToken(24);
  await db.insert(t.serverInvites).values({ serverId: id, email: b.email.toLowerCase(), role: b.role, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 7 * 86400_000) });
  await sendMail(b.email, "서버를 함께 관리하자는 초대가 왔어요", `${escapeHtml(a.user.name)}님이 서버를 함께 관리하자고 초대했어요.${facts([["서버", escapeHtml(a.server.name)], ["맡을 역할", ROLE_KO[b.role]], ["수락 기한", "7일"]])}${button(appUrl(`/invite/${token}`), "초대 수락하기")}`, { art: "team" });
  await logActivity({ serverId: id, userId: a.user.id, action: "member.invite", meta: { email: b.email, role: b.role } });
  return { ok: true };
});
