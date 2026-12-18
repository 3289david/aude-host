import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { serverAddresses, addExtra, removeAddress, setLabel, setRules, setPtr, usageOf, ptrReady, EXTRA_PER_SERVER, assignMain } from "@aude/core/ipv6";
import { route, requireServer, body, notFound, rateLimit } from "@/lib/http";

const Rule = z.object({ action: z.enum(["allow", "deny"]), proto: z.enum(["tcp", "udp", "any"]), ports: z.string().max(200), from: z.string().max(60), note: z.string().max(40).optional() });

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "network");
  // 예전에 만든 서버도 처음 열 때 주소를 받는다
  if (a.server.status === "ACTIVE") await assignMain(a.server).catch(() => null);
  const addresses = await serverAddresses(id);
  const node = a.server.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, a.server.nodeId), columns: { ip6AgentAt: true } }) : null;
  return { addresses, usage: await usageOf(addresses.map((x) => x.id)), limit: EXTRA_PER_SERVER, ptrReady: ptrReady(), live: !!node?.ip6AgentAt };
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "network");
  await rateLimit(`ip6:${a.user.id}`, 30, 60);
  const b = await body(req, z.discriminatedUnion("do", [
    z.object({ do: z.literal("add"), label: z.string().max(40).optional() }),
    z.object({ do: z.literal("remove"), addressId: z.string() }),
    z.object({ do: z.literal("label"), addressId: z.string(), label: z.string().max(40) }),
    z.object({ do: z.literal("rules"), addressId: z.string(), rules: z.array(Rule).max(50), openServerPorts: z.boolean() }),
    z.object({ do: z.literal("ptr"), addressId: z.string(), host: z.string().max(253) }),
  ]));
  if (b.do === "add") return addExtra(a.server, a.user.id, b.label);
  const addr = await db.query.ip6Addresses.findFirst({ where: and(eq(t.ip6Addresses.id, b.addressId), eq(t.ip6Addresses.serverId, id)) });
  if (!addr) throw notFound("주소를 찾을 수 없어요.");
  if (b.do === "remove") await removeAddress(addr, a.user.id);
  if (b.do === "label") await setLabel(addr, b.label);
  if (b.do === "rules") await setRules(addr, b.rules, b.openServerPorts, a.user.id);
  if (b.do === "ptr") await setPtr(addr, b.host, a.user.id);
  return { ok: true };
});
