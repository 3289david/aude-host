import { db, t, eq, asc } from "@aude/db";
import { route } from "@/lib/http";

export const GET = route(async () => {
  const plans = await db.select().from(t.plans).where(eq(t.plans.active, true)).orderBy(asc(t.plans.sortOrder), asc(t.plans.priceKrw));
  return plans.map((p) => ({ id: p.id, slug: p.slug, name: p.name, category: p.category, backend: p.backend, memoryMb: p.memoryMb, diskMb: p.diskMb, cpuPercent: p.cpuPercent, databases: p.databases, backups: p.backups, allocations: p.allocations, priceKrw: p.priceKrw, isFree: p.isFree }));
});
