import { z } from "zod";
import { db, t } from "@aude/db";
import { randomToken, sha256 } from "@aude/core/security";
import { sendMail, button, escapeHtml } from "@aude/core/mail";
import { appUrl } from "@aude/core/env";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

/** 소유권 이전 요청: 받는 사람이 메일 링크로 수락해야 이전된다 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "danger");
  if (a.server.ownerId !== a.user.id) throw bad("소유자만 이전할 수 있습니다.");
  const b = await body(req, z.object({ email: z.string().email() }));
  if (b.email.toLowerCase() === a.user.email) throw bad("본인에게 이전할 수 없습니다.");
  const token = randomToken(24);
  await db.insert(t.serverTransfers).values({ serverId: id, fromUserId: a.user.id, toEmail: b.email.toLowerCase(), tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3 * 86400_000) });
  await sendMail(b.email, "서버 소유권 이전", `${escapeHtml(a.user.name)} 님이 "${escapeHtml(a.server.name)}" 서버의 소유권을 넘기려 합니다. 수락하면 결제/갱신 책임도 넘어옵니다.${button(appUrl(`/transfer/${token}`), "소유권 받기")}`);
  await logActivity({ serverId: id, userId: a.user.id, action: "server.transfer_requested", meta: { to: b.email } });
  return { ok: true };
});
