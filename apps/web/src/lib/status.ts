import "server-only";
import { db, t, eq, and, gte, desc } from "@aude/db";
import { ops } from "@aude/core/serverOps";

export async function publicStatus(slug: string) {
  const s = await db.query.servers.findFirst({ where: and(eq(t.servers.statusSlug, slug), eq(t.servers.statusPublic, true)) });
  if (!s || s.status === "DELETED") return null;
  const since = new Date(Date.now() - 90 * 86400_000);
  const checks = await db.select({ ok: t.uptimeChecks.ok, at: t.uptimeChecks.createdAt, latencyMs: t.uptimeChecks.latencyMs }).from(t.uptimeChecks)
    .where(and(eq(t.uptimeChecks.serverId, s.id), gte(t.uptimeChecks.createdAt, since))).orderBy(desc(t.uptimeChecks.createdAt)).limit(20000);
  let state = "unknown";
  try { state = (await ops.resources(s)).state; } catch { /* 노드 연결 불가 */ }
  const days: Record<string, { ok: number; total: number }> = {};
  for (const c of checks) {
    const d = new Date(c.at.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
    days[d] ??= { ok: 0, total: 0 };
    days[d].total++;
    if (c.ok) days[d].ok++;
  }
  const total = checks.length, okN = checks.filter((c) => c.ok).length;
  return {
    name: s.name, category: s.category, state: s.maintenance ? "maintenance" : s.status !== "ACTIVE" ? "suspended" : state,
    maintenanceMsg: s.maintenanceMsg, discordInvite: s.discordInvite,
    uptime90d: total ? okN / total : null, lastLatencyMs: checks[0]?.latencyMs ?? null,
    days: Object.entries(days).sort().map(([day, v]) => ({ day, ratio: v.ok / v.total })),
    monitored: !!s.healthcheckType,
  };
}
