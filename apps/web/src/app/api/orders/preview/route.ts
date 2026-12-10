import { z } from "zod";
import { previewOrder } from "@aude/core/billing";
import { route, requireUser, body } from "@/lib/http";

// 결제 전 금액 미리 보기: 이벤트 할인 · 내 쿠폰 중 가장 큰 것이 붙은 금액
const S = z.object({
  type: z.enum(["NEW_SERVER", "RENEWAL", "UPGRADE", "POOL", "POOL_RENEWAL", "POOL_UPGRADE"]),
  payload: z.object({
    planId: z.string().optional(), serverId: z.string().optional(), eggId: z.string().optional(), newPlanId: z.string().optional(),
    poolId: z.string().optional(), memoryMb: z.number().int().optional(), diskMb: z.number().int().optional(), cpuPercent: z.number().int().optional(),
  }),
});

export const POST = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, S);
  return previewOrder(u.id, b.type, b.payload);
});
