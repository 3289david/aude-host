import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { route, requireUser, body } from "@/lib/http";

const Vars = z.record(z.string().regex(/^[A-Z_][A-Z0-9_]*$/), z.string().max(2000));

export const GET = route(async () => {
  const u = await requireUser();
  return db.select().from(t.envGroups).where(eq(t.envGroups.ownerId, u.id));
});

export const POST = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, z.object({ name: z.string().min(1).max(50), vars: Vars }));
  const [g] = await db.insert(t.envGroups).values({ ownerId: u.id, name: b.name, vars: b.vars }).returning();
  return g;
});
