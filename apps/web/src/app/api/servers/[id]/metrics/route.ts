import { db, t, eq, and, gte, asc } from "@aude/db";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (req, { id }) => {
  await requireServer(id, "view");
  const hours = Math.min(168, Math.max(1, Number(req.nextUrl.searchParams.get("hours") ?? 24)));
  const since = new Date(Date.now() - hours * 3600_000);
  const samples = await db.select({ cpu: t.resourceSamples.cpu, memoryMb: t.resourceSamples.memoryMb, diskMb: t.resourceSamples.diskMb, netRxKb: t.resourceSamples.netRxKb, netTxKb: t.resourceSamples.netTxKb, at: t.resourceSamples.createdAt })
    .from(t.resourceSamples).where(and(eq(t.resourceSamples.serverId, id), gte(t.resourceSamples.createdAt, since))).orderBy(asc(t.resourceSamples.createdAt));
  const uptime = await db.select({ ok: t.uptimeChecks.ok, latencyMs: t.uptimeChecks.latencyMs, at: t.uptimeChecks.createdAt })
    .from(t.uptimeChecks).where(and(eq(t.uptimeChecks.serverId, id), gte(t.uptimeChecks.createdAt, since))).orderBy(asc(t.uptimeChecks.createdAt));
  return { samples, uptime };
});
