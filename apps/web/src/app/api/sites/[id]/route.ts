import { z } from "zod";
import { updateSite, deleteSite } from "@aude/core/sites";
import { route, requireUser, body } from "@/lib/http";

const S = z.object({ spa: z.boolean().optional(), name: z.string().min(2).max(40).optional() });

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  return updateSite(id, u.id, u.role === "ADMIN", await body(req, S));
});

export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  await deleteSite(id, u.id, u.role === "ADMIN");
  return { ok: true };
});
