import { z } from "zod";
import { db, t, eq, and, ne } from "@aude/db";
import { addExtra, removeAddress, setPtr, setRules, setLabel } from "@aude/core/ipv6";
import { route, apiTokenUser, body, notFound, forbidden } from "@/lib/http";

const Rule = z.object({ action: z.enum(["allow", "deny"]), proto: z.enum(["tcp", "udp", "any"]), ports: z.string().max(200), from: z.string().max(60), note: z.string().max(40).optional() });
const view = (a: typeof t.ip6Addresses.$inferSelect) => ({ id: a.id, address: a.address, serverId: a.serverId, kind: a.kind, label: a.label, ptr: a.ptr, rules: a.rules, openServerPorts: a.openServerPorts, rxBytes: a.rxBytes, txBytes: a.txBytes, conns: a.conns, lastSeenAt: a.lastSeenAt });

/** 내 IPv6 주소 목록. ?serverId= 로 서버 하나만 */
export const GET = route(async (req) => {
  const { user, token } = await apiTokenUser(req, "ipv6:read");
  const sid = new URL(req.url).searchParams.get("serverId") ?? token.serverId;
  const rows = await db.select().from(t.ip6Addresses).where(and(eq(t.ip6Addresses.ownerId, user.id), ...(sid ? [eq(t.ip6Addresses.serverId, sid)] : [])));
  return { data: rows.map(view) };
});

/** 주소 받기 · 돌려주기 · 역방향 DNS · 방화벽 */
export const POST = route(async (req) => {
  const { user, token } = await apiTokenUser(req, "ipv6:write");
  const b = await body(req, z.discriminatedUnion("action", [
    z.object({ action: z.literal("allocate"), serverId: z.string(), label: z.string().max(40).optional() }),
    z.object({ action: z.literal("release"), id: z.string() }),
    z.object({ action: z.literal("ptr"), id: z.string(), host: z.string().max(253) }),
    z.object({ action: z.literal("label"), id: z.string(), label: z.string().max(40) }),
    z.object({ action: z.literal("firewall"), id: z.string(), rules: z.array(Rule).max(50), openServerPorts: z.boolean().default(true) }),
  ]));
  if (b.action === "allocate") {
    if (token.serverId && token.serverId !== b.serverId) throw forbidden("이 토큰은 다른 서버 전용이에요.");
    const s = await db.query.servers.findFirst({ where: and(eq(t.servers.id, b.serverId), eq(t.servers.ownerId, user.id), ne(t.servers.status, "DELETED")) });
    if (!s) throw notFound("서버를 찾을 수 없어요.");
    return { data: view(await addExtra(s, user.id, b.label, "api")) };
  }
  const a = await db.query.ip6Addresses.findFirst({ where: and(eq(t.ip6Addresses.id, b.id), eq(t.ip6Addresses.ownerId, user.id)) });
  if (!a || (token.serverId && a.serverId !== token.serverId)) throw notFound("주소를 찾을 수 없어요.");
  if (b.action === "release") await removeAddress(a, user.id);
  if (b.action === "ptr") await setPtr(a, b.host, user.id);
  if (b.action === "label") await setLabel(a, b.label);
  if (b.action === "firewall") await setRules(a, b.rules, b.openServerPorts, user.id);
  return { data: { ok: true } };
});
