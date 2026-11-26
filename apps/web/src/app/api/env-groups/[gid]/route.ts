import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { route, requireUser, body } from "@/lib/http";

export const PUT = route<{ gid: string }>(async (req, { gid }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ name: z.string().min(1).max(50), vars: z.record(z.string().regex(/^[A-Z_][A-Z0-9_]*$/), z.string().max(2000)) }));
  await db.update(t.envGroups).set(b).where(and(eq(t.envGroups.id, gid), eq(t.envGroups.ownerId, u.id)));
  return { ok: true };
});

export const DELETE = route<{ gid: string }>(async (_req, { gid }) => {
  const u = await requireUser();
  await db.delete(t.envGroups).where(and(eq(t.envGroups.id, gid), eq(t.envGroups.ownerId, u.id)));
  return { ok: true };
});
