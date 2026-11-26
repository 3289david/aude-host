import { db, t, eq, asc } from "@aude/db";
import { route } from "@/lib/http";

export const GET = route(async () => {
  const eggs = await db.select().from(t.eggs).where(eq(t.eggs.enabled, true)).orderBy(asc(t.eggs.name));
  return eggs.map((e) => ({ id: e.id, name: e.name, description: e.description, category: e.category, variant: e.variant, allowCustomImage: e.allowCustomImage }));
});
