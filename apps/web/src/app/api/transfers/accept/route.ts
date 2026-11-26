import { z } from "zod";
import { db, t, eq, and, gt, isNull } from "@aude/db";
import { sha256 } from "@aude/core/security";
import { transferOwnership } from "@aude/core/provisioning";
import { route, requireVerifiedUser, body, bad } from "@/lib/http";

export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const { token } = await body(req, z.object({ token: z.string() }));
  const tr = await db.query.serverTransfers.findFirst({ where: and(eq(t.serverTransfers.tokenHash, sha256(token)), gt(t.serverTransfers.expiresAt, new Date()), isNull(t.serverTransfers.acceptedAt)) });
  if (!tr) throw bad("만료되었거나 잘못된 링크입니다.");
  if (tr.toEmail !== u.email) throw bad("이전받을 이메일 계정으로 로그인하세요.");
  const s = await db.query.servers.findFirst({ where: eq(t.servers.id, tr.serverId) });
  if (!s || s.ownerId !== tr.fromUserId) throw bad("이미 소유자가 바뀐 서버입니다.");
  await transferOwnership(tr.serverId, u.id, u.id);
  await db.update(t.serverTransfers).set({ acceptedAt: new Date() }).where(eq(t.serverTransfers.id, tr.id));
  return { serverId: tr.serverId };
});
