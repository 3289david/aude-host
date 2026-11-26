import { db, eq } from "@aude/db";
import { RESOURCES } from "@/lib/adminResources";
import { route, requireAdminArea, body, notFound } from "@/lib/http";
import { logActivity } from "@aude/core/activity";

type P = { res: string; rid: string };

function res(name: string) {
  const r = RESOURCES[name];
  if (!r) throw notFound("알 수 없는 리소스");
  return r;
}
const pkCol = (r: (typeof RESOURCES)[string]) => (r.table as never as Record<string, never>)[r.pk ?? "id"];

export const PUT = route<P>(async (req, p) => {
  const r = res(p.res);
  const u = await requireAdminArea(r.area);
  const data = await body(req, r.schema.partial());
  const rows = (await db.update(r.table as never).set(data as never).where(eq(pkCol(r), p.rid)).returning()) as unknown[];
  const row = rows[0];
  await logActivity({ userId: u.id, action: `admin.${p.res}.update`, meta: { id: p.rid, ...data } });
  return row ?? null;
});

export const DELETE = route<P>(async (_req, p) => {
  const r = res(p.res);
  const u = await requireAdminArea(r.area);
  await db.delete(r.table as never).where(eq(pkCol(r), p.rid));
  await logActivity({ userId: u.id, action: `admin.${p.res}.delete`, meta: { id: p.rid } });
  return { ok: true };
});
