import { db, t, eq, asc } from "@aude/db";
import { BOT_VARIANTS } from "@aude/core/catalog";
import { route } from "@/lib/http";

export const GET = route(async () => {
  const eggs = await db.select().from(t.eggs).where(eq(t.eggs.enabled, true)).orderBy(asc(t.eggs.name));
  return eggs.filter((e) => e.category !== "DISCORD_BOT" || BOT_VARIANTS.includes((e.variant ?? "").toLowerCase())).map((e) => ({ id: e.id, name: e.name, description: e.description, category: e.category, variant: e.variant, allowCustomImage: e.allowCustomImage }));
});
