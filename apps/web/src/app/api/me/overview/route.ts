import { db, t, sql, eq, and, ne } from "@aude/db";
import { route, requireUser } from "@/lib/http";

/** 대시보드용: 내 서버들의 7일 가동률 · 마지막 확인 결과 */
export const GET = route(async () => {
  const u = await requireUser();
  const mine = await db.select({ id: t.servers.id }).from(t.servers)
    .innerJoin(t.serverMembers, eq(t.serverMembers.serverId, t.servers.id))
    .where(and(eq(t.serverMembers.userId, u.id), ne(t.servers.status, "DELETED")));
  if (mine.length === 0) return { uptime: {} };
  const idList = sql.join(mine.map((s) => sql`${s.id}`), sql`, `);

  const rows = (await db.execute(sql`
    select server_id, avg(case when ok then 1 else 0 end)::float as ratio,
           (array_agg(ok order by created_at desc))[1] as last_ok
    from uptime_checks where server_id in (${idList}) and created_at >= now() - interval '7 days'
    group by 1`)) as unknown as { server_id: string; ratio: number; last_ok: boolean }[];

  return { uptime: Object.fromEntries(rows.map((r) => [r.server_id, { ratio: r.ratio, lastOk: r.last_ok }])) };
});
