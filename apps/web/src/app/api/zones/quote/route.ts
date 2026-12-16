import { z } from "zod";
import { quoteDomains } from "@aude/core/registrar";
import { body, rateLimit, requireUser, route } from "@/lib/http";
import { run } from "@/lib/run";

/** 담은 도메인의 기간별 가격과 할인 */
export const POST = route(async (req) => { const u = await requireUser(); await rateLimit(`zone-quote:${u.id}`, 120, 600); const b = await body(req, z.object({ domains: z.array(z.string().max(253)).min(1).max(10) })); return run(() => quoteDomains(b.domains)); });
