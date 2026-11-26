// 포인트 증감. 포인트는 오직 결제(충전)로만 늘어난다.
import { db, t, eq, and, sql, gte } from "@aude/db";

export class InsufficientPoints extends Error {
  constructor() { super("포인트가 부족합니다."); }
}

/** 포인트가 늘어날 수 있는 유일한 사유: 결제로 충전, 결제 취소에 따른 환불 */
export const PAID_POINT_REASONS = new Set(["charge", "refund"]);

/**
 * 포인트 증감. delta<0 이면 잔액 확인 후 차감(원자적).
 * dedupe 를 주면 같은 (reason, refId) 로 두 번 처리하지 않는다.
 */
export async function changePoints(userId: string, delta: number, reason: string, refId?: string, opts: { dedupe?: boolean } = {}) {
  if (delta > 0 && !PAID_POINT_REASONS.has(reason)) return null; // 결제가 아닌 적립은 없다
  return db.transaction(async (tx) => {
    if (opts.dedupe && refId) {
      const dup = await tx.query.pointLogs.findFirst({ where: and(eq(t.pointLogs.userId, userId), eq(t.pointLogs.reason, reason), eq(t.pointLogs.refId, refId)) });
      if (dup) return null;
    }
    const [u] = await tx
      .update(t.users)
      .set({ points: sql`${t.users.points} + ${delta}` })
      .where(delta < 0 ? and(eq(t.users.id, userId), gte(t.users.points, -delta)) : eq(t.users.id, userId))
      .returning({ points: t.users.points });
    if (!u) throw new InsufficientPoints();
    await tx.insert(t.pointLogs).values({ userId, delta, reason, refId: refId ?? null });
    return u;
  });
}
