import { z } from "zod";
import { db, t, eq, and, gt } from "@aude/db";
import { sha256 } from "@aude/core/security";
import { logActivity } from "@aude/core/activity";
import { route, requireVerifiedUser, body, bad } from "@/lib/http";

export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const { token } = await body(req, z.object({ token: z.string() }));
  const inv = await db.query.serverInvites.findFirst({ where: and(eq(t.serverInvites.tokenHash, sha256(token)), gt(t.serverInvites.expiresAt, new Date())) });
  if (!inv) throw bad("만료되었거나 잘못된 초대입니다.");
  if (inv.email !== u.email) throw bad("초대받은 이메일 계정으로 로그인하세요.");
  await db.insert(t.serverMembers).values({ serverId: inv.serverId, userId: u.id, role: inv.role }).onConflictDoUpdate({ target: [t.serverMembers.serverId, t.serverMembers.userId], set: { role: inv.role } });
  await db.delete(t.serverInvites).where(eq(t.serverInvites.id, inv.id));
  await logActivity({ serverId: inv.serverId, userId: u.id, action: "member.joined", meta: { role: inv.role } });
  return { serverId: inv.serverId };
});
