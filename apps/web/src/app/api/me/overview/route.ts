import { db, t, sql, eq, and, ne, inArray, desc } from "@aude/db";
import { route, requireUser } from "@/lib/http";

/** 대시보드용: 내 서버들의 24시간 사용량 · 7일 가동률 · 최근 활동 */
export const GET = route(async () => {
  const u = await requireUser();
  const mine = await db.select({ id: t.servers.id, name: t.servers.name }).from(t.servers)
    .innerJoin(t.serverMembers, eq(t.serverMembers.serverId, t.servers.id))
    .where(and(eq(t.serverMembers.userId, u.id), ne(t.servers.status, "DELETED")));
  if (mine.length === 0) return { usage: {}, uptime: {}, activity: [] };
  const ids = mine.map((s) => s.id);
  const idList = sql.join(ids.map((i) => sql`${i}`), sql`, `);

  const usageRows = (await db.execute(sql`
    select server_id, to_char(date_trunc('hour', created_at at time zone 'Asia/Seoul'), 'YYYY-MM-DD"T"HH24') as hour,
           avg(cpu)::float as cpu, avg(memory_mb)::float as mem
    from resource_samples where server_id in (${idList}) and created_at >= now() - interval '24 hours'
    group by 1, 2 order by 2`)) as unknown as { server_id: string; hour: string; cpu: number; mem: number }[];
  const uptimeRows = (await db.execute(sql`
    select server_id, avg(case when ok then 1 else 0 end)::float as ratio,
           (array_agg(ok order by created_at desc))[1] as last_ok
    from uptime_checks where server_id in (${idList}) and created_at >= now() - interval '7 days'
    group by 1`)) as unknown as { server_id: string; ratio: number; last_ok: boolean }[];

  const usage: Record<string, { hour: string; cpu: number; mem: number }[]> = {};
  for (const r of usageRows) (usage[r.server_id] ??= []).push({ hour: r.hour, cpu: Math.round(r.cpu), mem: Math.round(r.mem) });
  const uptime = Object.fromEntries(uptimeRows.map((r) => [r.server_id, { ratio: r.ratio, lastOk: r.last_ok }]));

  const names = new Map(mine.map((s) => [s.id, s.name]));
  const logs = await db.select({ id: t.activityLogs.id, serverId: t.activityLogs.serverId, action: t.activityLogs.action, at: t.activityLogs.createdAt, who: t.users.name })
    .from(t.activityLogs).leftJoin(t.users, eq(t.users.id, t.activityLogs.userId))
    .where(inArray(t.activityLogs.serverId, ids)).orderBy(desc(t.activityLogs.createdAt)).limit(40);
  const activity = logs.map((l) => ({ ...l, server: names.get(l.serverId ?? "") ?? "" }));

  return { usage, uptime, activity };
});
