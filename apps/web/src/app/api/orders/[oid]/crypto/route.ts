import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { createCryptoPayment } from "@aude/core/cryptoPay";
import { route, requireUser, body, notFound } from "@/lib/http";

export const POST = route<{ oid: string }>(async (req, { oid }) => {
  const u = await requireUser();
  const o = await db.query.orders.findFirst({ where: and(eq(t.orders.id, oid), eq(t.orders.userId, u.id)) });
  if (!o) throw notFound();
  const { asset } = await body(req, z.object({ asset: z.enum(["USDT_TRC20", "USDT_SOL", "BTC", "LTC", "TRX", "SOL"]) }));
  return createCryptoPayment(oid, asset);
});
