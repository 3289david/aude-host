import { z } from "zod";
import { setFirewall, setRateLimit, setRedirects, setMonitor } from "@aude/core/zones";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
const list = (n: number) => z.array(z.string().max(60)).max(n).optional();

/** 방화벽 · 속도 제한 · 리디렉션 · 상태 확인 */
export const PUT = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  await rateLimit(`zone-sec:${u.id}`, 60, 600);
  const b = await body(req, z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("firewall"), blockIps: list(200), allowIps: list(200), blockCountries: list(250), challengeCountries: list(250), blockPaths: list(20) }),
    z.object({ kind: z.literal("rateLimit"), on: z.boolean(), path: z.string().max(200), requests: z.number().int(), action: z.enum(["block", "managed_challenge"]), bots: z.boolean().optional() }),
    z.object({ kind: z.literal("redirects"), list: z.array(z.object({ from: z.string().max(300), to: z.string().max(500), code: z.union([z.literal(301), z.literal(302)]) })).max(10) }),
    z.object({ kind: z.literal("monitor"), on: z.boolean(), path: z.string().max(200).optional() }),
  ]));
  await wrap(async () => {
    if (b.kind === "firewall") return setFirewall(id, u, b);
    if (b.kind === "rateLimit") return setRateLimit(id, u, b);
    if (b.kind === "redirects") return setRedirects(id, u, b.list);
    return setMonitor(id, u, b.on, b.path);
  });
  return { ok: true };
});
