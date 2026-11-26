import { z } from "zod";
import { db, t, eq, desc, isNull } from "@aude/db";
import { matchBankDeposit, markPaid } from "@aude/core/billing";
import { route, requireAdminArea, body } from "@/lib/http";

export const GET = route(async () => {
  await requireAdminArea("billing");
  return db.select().from(t.bankDeposits).where(isNull(t.bankDeposits.orderId)).orderBy(desc(t.bankDeposits.depositedAt)).limit(200);
});

/** 수동 입금 등록(통장 확인 후) 또는 미매칭 입금을 주문에 연결 */
export const POST = route(async (req) => {
  const u = await requireAdminArea("billing");
  const b = await body(req, z.union([
    z.object({ depositId: z.string(), orderId: z.string() }),
    z.object({ depositorName: z.string(), amountKrw: z.number().int().positive(), depositedAt: z.coerce.date() }),
  ]));
  if ("depositId" in b) {
    await db.update(t.bankDeposits).set({ orderId: b.orderId }).where(eq(t.bankDeposits.id, b.depositId));
    return markPaid(b.orderId, `admin-deposit:${u.email}`);
  }
  return matchBankDeposit({ externalId: `manual-${crypto.randomUUID()}`, depositorName: b.depositorName, amountKrw: b.amountKrw, depositedAt: b.depositedAt, raw: { manual: true, by: u.email } });
});
