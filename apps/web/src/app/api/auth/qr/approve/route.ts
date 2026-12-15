import { z } from "zod";
import { db, t, eq, and, gt } from "@aude/db";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

/** 로그인한 휴대폰에서 허락하기. 컴퓨터 화면의 숫자를 적어야 해서, 남이 보낸 QR 을 찍는 실수를 막는다 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`qr-approve:${u.id}`, 20, 600);
  const b = await body(req, z.object({ id: z.string().max(60), number: z.string().max(4).default(""), ok: z.boolean() }));
  const live = and(eq(t.qrLogins.id, b.id), eq(t.qrLogins.status, "PENDING"), gt(t.qrLogins.expiresAt, new Date()));
  const q = await db.query.qrLogins.findFirst({ where: live });
  if (!q) throw bad("만료된 QR 이에요. 컴퓨터에서 새로 만들어 주세요.");
  const match = b.ok && q.number === b.number.trim();
  await db.update(t.qrLogins).set(match ? { status: "APPROVED", userId: u.id } : { status: "DENIED" }).where(live);
  if (b.ok && !match) throw bad("숫자가 달라서 취소했어요. 컴퓨터에서 QR 을 새로 만들어 주세요.");
  return { ok: true };
});
