import { z } from "zod";
import { updateMonitor, deleteMonitor } from "@aude/core/freeTools";
import { route, requireUser, body } from "@/lib/http";

export const PATCH = route<{ mid: string }>(async (req, { mid }) => {
  const u = await requireUser();
  const b = await body(req, z.object({
    name: z.string().max(40).optional(), kind: z.enum(["http", "tcp"]).optional(), target: z.string().max(300).optional(),
    discordWebhook: z.string().max(300).nullable().optional(), emailAlert: z.boolean().optional(), paused: z.boolean().optional(),
  }));
  await updateMonitor(u.id, mid, b);
  return { ok: true };
});

export const DELETE = route<{ mid: string }>(async (_req, { mid }) => {
  const u = await requireUser();
  await deleteMonitor(u.id, mid);
  return { ok: true };
});
