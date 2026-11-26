import { db, desc, asc } from "@aude/db";
import { RESOURCES } from "@/lib/adminResources";
import { route, requireAdminArea, body, notFound } from "@/lib/http";
import { logActivity } from "@aude/core/activity";

function res(name: string) {
  const r = RESOURCES[name];
  if (!r) throw notFound("알 수 없는 리소스");
  return r;
}

export const GET = route<{ res: string }>(async (_req, p) => {
  const r = res(p.res);
  await requireAdminArea(r.area);
  const tbl = r.table as never as Record<string, unknown>;
  const order = "createdAt" in tbl ? desc(tbl.createdAt as never) : "sortOrder" in tbl ? asc(tbl.sortOrder as never) : undefined;
  const q = db.select().from(r.table as never);
  return order ? q.orderBy(order).limit(500) : q.limit(500);
});

export const POST = route<{ res: string }>(async (req, p) => {
  const r = res(p.res);
  const u = await requireAdminArea(r.area);
  const data = await body(req, r.schema);
  const rows = (await db.insert(r.table as never).values(data as never).returning()) as unknown[];
  const row = rows[0];
  await logActivity({ userId: u.id, action: `admin.${p.res}.create`, meta: data });
  return row;
});
