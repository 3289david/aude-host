import { z } from "zod";
import { listDdns, createDdns, rotateDdns, deleteDdns } from "@aude/core/ddns";
import { apiUrl } from "@aude/core/env";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

/** 동적 DNS 이름 목록과 부를 주소 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  return { hosts: await wrap(() => listDdns(id, u)), endpoint: apiUrl("/ddns/update") };
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  await rateLimit(`ddns-make:${u.id}`, 20, 3600);
  const b = await body(req, z.discriminatedUnion("do", [
    z.object({ do: z.literal("create"), name: z.string().max(100) }),
    z.object({ do: z.literal("rotate"), hostId: z.string() }),
    z.object({ do: z.literal("delete"), hostId: z.string() }),
  ]));
  if (b.do === "create") return wrap(() => createDdns(id, u, b.name));
  if (b.do === "rotate") return wrap(() => rotateDdns(id, u, b.hostId));
  await wrap(() => deleteDdns(id, u, b.hostId));
  return { ok: true };
});
