import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad, notFound } from "@/lib/http";

type P = { id: string; mid: string };

export const PATCH = route<P>(async (req, { id, mid }) => {
  const a = await requireServer(id, "members");
  const { role } = await body(req, z.object({ role: z.enum(["ADMIN", "MODERATOR", "DEVELOPER", "VIEWER"]) }));
  if (role === "ADMIN" && a.role !== "OWNER") throw bad("관리자 역할은 소유자만 부여할 수 있어요.");
  const m = await db.query.serverMembers.findFirst({ where: and(eq(t.serverMembers.id, mid), eq(t.serverMembers.serverId, id)) });
  if (!m) throw notFound();
  if (m.role === "OWNER") throw bad("소유자 역할은 바꿀 수 없어요.");
  if (m.role === "ADMIN" && a.role !== "OWNER") throw bad("관리자의 역할은 소유자만 바꿀 수 있어요.");
  await db.update(t.serverMembers).set({ role }).where(eq(t.serverMembers.id, mid));
  await logActivity({ serverId: id, userId: a.user.id, action: "member.role", meta: { member: m.userId, role } });
  return { ok: true };
});

/** 멤버 제거 또는 초대 취소 (mid 가 초대 ID 일 수도 있음) */
export const DELETE = route<P>(async (_req, { id, mid }) => {
  const a = await requireServer(id, "members");
  const m = await db.query.serverMembers.findFirst({ where: and(eq(t.serverMembers.id, mid), eq(t.serverMembers.serverId, id)) });
  if (m) {
    if (m.role === "OWNER") throw bad("소유자는 제거할 수 없어요.");
    if (m.role === "ADMIN" && a.role !== "OWNER") throw bad("관리자는 소유자만 제거할 수 있어요.");
    await db.delete(t.serverMembers).where(eq(t.serverMembers.id, mid));
    await logActivity({ serverId: id, userId: a.user.id, action: "member.remove", meta: { member: m.userId } });
  } else {
    await db.delete(t.serverInvites).where(and(eq(t.serverInvites.id, mid), eq(t.serverInvites.serverId, id)));
  }
  return { ok: true };
});
