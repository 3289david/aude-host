import { z } from "zod";
import { updateShortLink, deleteShortLink } from "@aude/core/freeTools";
import { route, requireUser, body } from "@/lib/http";

export const PATCH = route<{ lid: string }>(async (req, { lid }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ target: z.string().max(1000) }));
  await updateShortLink(u.id, lid, b.target);
  return { ok: true };
});

export const DELETE = route<{ lid: string }>(async (_req, { lid }) => {
  const u = await requireUser();
  await deleteShortLink(u.id, lid);
  return { ok: true };
});
