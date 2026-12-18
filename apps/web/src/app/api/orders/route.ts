import { z } from "zod";
import { db, t, eq, desc } from "@aude/db";
import { createOrder } from "@aude/core/billing";
import { workspaceTarget } from "@aude/core/workspaces";
import { run } from "@/lib/run";
import { wsForNew } from "@/lib/ws";
import { route, requireVerifiedUser, requireUser, body, rateLimit, forbidden } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  return db.select().from(t.orders).where(eq(t.orders.userId, u.id)).orderBy(desc(t.orders.createdAt)).limit(100);
});

const S = z.object({
  type: z.enum(["NEW_SERVER", "RENEWAL", "UPGRADE", "AI_CREDIT", "POINT_CHARGE", "POOL", "POOL_RENEWAL", "POOL_UPGRADE", "DOMAIN"]),
  method: z.enum(["BANK_TRANSFER", "GROBLE", "CARD", "CRYPTO", "POINTS"]),
  payload: z.object({
    planId: z.string().optional(), serverId: z.string().optional(), serverName: z.string().max(60).optional(),
    eggId: z.string().optional(), presetId: z.string().optional(), newPlanId: z.string().optional(),
    credits: z.number().int().optional(), points: z.number().int().optional(),
    domain: z.string().max(253).optional(), domains: z.array(z.string().max(253)).max(10).optional(), renewZoneId: z.string().max(60).optional(), years: z.number().int().min(1).max(10).optional(), workspaceId: z.string().optional(),
    poolId: z.string().optional(), memoryMb: z.number().int().optional(), diskMb: z.number().int().optional(), cpuPercent: z.number().int().optional(),
  }),
  couponCode: z.string().max(40).optional(),
  depositorName: z.string().max(30).optional(),
});

export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  await rateLimit(`order:${u.id}`, 20, 3600);
  const b = await body(req, S);
  if (process.env.PAYMENT_REQUIRES_PHONE === "true" && !u.phoneVerifiedAt && b.method !== "POINTS") throw forbidden("결제 전 휴대폰 본인인증이 필요해요.");
  // 서버와 도메인은 지금 고른 워크스페이스에 만든다
  const ws = ["NEW_SERVER", "POOL", "DOMAIN"].includes(b.type) && !b.payload.renewZoneId ? await run(async () => workspaceTarget(b.payload.workspaceId ?? await wsForNew(u.id), u, b.type === "DOMAIN" ? "BILLING" : "MEMBER")) : undefined;
  const o = await createOrder({ userId: u.id, type: b.type, method: b.method, payload: { ...b.payload, workspaceId: ws ?? undefined }, couponCode: b.couponCode, depositorName: b.depositorName });
  // 유료 서버는 결제가 끝나면 서버가 바로 만들어진다: 그 서버로 보내 준다
  const done = o.status === "FULFILLED" ? await db.query.orders.findFirst({ where: eq(t.orders.id, o.id) }) : null;
  return { id: o.id, status: o.status, amountKrw: o.amountKrw, serverId: done?.payload.serverId ?? null };
});
