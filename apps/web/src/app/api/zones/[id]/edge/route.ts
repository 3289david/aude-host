import { z } from "zod";
import { blockEvents, createDdns, deleteDdns, listDdns, setFailover, setRules } from "@aude/core/edge";
import { apiUrl } from "@aude/core/env";
import { route, requireUser, body, rateLimit } from "@/lib/http";
import { run } from "@/lib/run";

/** 도메인의 DDNS 목록과 막은 요청 기록 */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  return run(async () => (req.nextUrl.searchParams.get("s") === "events" ? { events: await blockEvents(id, u) } : { ddns: await listDdns(id, u), url: apiUrl("/v1/ddns") }));
});
const path = z.string().min(1).max(200);
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("rules"), cache: z.array(z.object({ path, ttl: z.number().int() })).max(10).optional(), headers: z.array(z.object({ name: z.string().max(64), value: z.string().max(1000) })).max(20).optional(), secure: z.boolean().optional(), rewrites: z.array(z.object({ from: path, to: path })).max(10).optional() }),
  z.object({ do: z.literal("ddns"), name: z.string().max(253) }), z.object({ do: z.literal("dropDdns"), ddns: z.string().max(60) }),
  z.object({ do: z.literal("failover"), on: z.boolean(), backup: z.string().max(60) }),
]);
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(); await rateLimit(`zone-edge:${u.id}`, 60, 600); const b = await body(req, Act);
  return (await run<unknown>(async () => { switch (b.do) {
    case "rules": return setRules(id, u, { cache: b.cache, headers: b.headers, secure: b.secure, rewrites: b.rewrites });
    case "ddns": return createDdns(id, u, b.name); case "dropDdns": return deleteDdns(id, u, b.ddns);
    case "failover": return setFailover(id, u, b);
  } })) ?? { ok: true };
});
