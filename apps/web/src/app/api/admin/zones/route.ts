import { z } from "zod";
import { margin, markRegistered, priceTable, registeringQueue } from "@aude/core/registrar";
import { route, requireAdminArea, body, bad } from "@/lib/http";

/** 등록을 기다리는 도메인 (결제 끝, 등록 업체에서 등록할 것) */
export const GET = route(async (req) => {
  await requireAdminArea("billing");
  if (req.nextUrl.searchParams.get("s") === "prices") return { rows: await priceTable(), margin: margin() };
  return registeringQueue();
});

/** 등록 업체에서 등록을 마쳤을 때 */
export const POST = route(async (req) => {
  await requireAdminArea("billing");
  const b = await body(req, z.object({ zoneId: z.string(), years: z.number().int().min(1).max(10) }));
  try { await markRegistered(b.zoneId, b.years); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
  return { ok: true };
});
