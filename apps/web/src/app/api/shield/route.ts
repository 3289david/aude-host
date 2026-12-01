import { db, t, eq, and, ne, gt, inArray, sql } from "@aude/db";
import { ensurePolicy, profileFor, gatewayOnline, emergency, attackOn } from "@aude/core/shield";
import { route, requireUser } from "@/lib/http";

/** 내 모든 서비스의 보안 현황 */
export const GET = route(async () => {
  const u = await requireUser();
  const mem = await db.select({ id: t.serverMembers.serverId }).from(t.serverMembers).where(eq(t.serverMembers.userId, u.id));
  const servers = mem.length ? await db.select().from(t.servers).where(and(inArray(t.servers.id, mem.map((m) => m.id)), ne(t.servers.status, "DELETED"))) : [];
  const pols = await Promise.all(servers.map((s) => ensurePolicy(s)));
  const gwIds = [...new Set(pols.map((p) => p.gatewayId).filter((x): x is string => !!x))];
  const gws = gwIds.length ? await db.select().from(t.shieldGateways).where(inArray(t.shieldGateways.id, gwIds)) : [];
  const allGw = await db.select({ enabled: t.shieldGateways.enabled, lastSeenAt: t.shieldGateways.lastSeenAt, role: t.shieldGateways.role }).from(t.shieldGateways).where(eq(t.shieldGateways.role, "gateway"));
  const since = new Date(Date.now() - 86_400_000);
  const ids = servers.map((s) => s.id);
  const blocked = ids.length ? await db.select({ s: t.shieldEvents.serverId, n: sql<number>`coalesce(sum(${t.shieldEvents.count}),0)::int` }).from(t.shieldEvents).where(and(inArray(t.shieldEvents.serverId, ids), gt(t.shieldEvents.createdAt, since))).groupBy(t.shieldEvents.serverId) : [];
  const items = servers.map((s, i) => {
    const p = pols[i]!;
    const gw = gws.find((g) => g.id === p.gatewayId);
    const ok = p.mode === "AGENT" || p.mode === "CLOUDFLARE" || (gw ? gatewayOnline(gw) : false);
    return { id: s.id, name: s.name, category: s.category, mode: p.mode, label: profileFor(s).label, underAttack: attackOn(p.settings), protected: ok, blocked24h: blocked.find((b) => b.s === s.id)?.n ?? 0, gateway: gw?.name ?? null };
  });
  return {
    items, emergency: await emergency(),
    totals: { services: items.length, protected: items.filter((x) => x.protected).length, blocked24h: items.reduce((a, x) => a + x.blocked24h, 0), gatewaysOnline: allGw.filter(gatewayOnline).length, gateways: allGw.length },
  };
});
