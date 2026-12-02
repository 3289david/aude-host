import { z } from "zod";
import { updateTunnel, deleteTunnel, setTunnelSubdomain } from "@aude/core/tunnels";
import { route, requireUser, body } from "@/lib/http";

const S = z.object({
  name: z.string().trim().min(1).max(30).optional(),
  localPort: z.number().int().min(1).max(65535).optional(),
  subdomain: z.string().trim().max(32).nullable().optional(),
  base: z.string().max(60).optional(),
});

export const PATCH = route<{ tid: string }>(async (req, { tid }) => {
  const u = await requireUser();
  const b = await body(req, S);
  await updateTunnel(u.id, tid, b);
  if (b.subdomain !== undefined) return { subdomain: await setTunnelSubdomain(u.id, tid, b.subdomain || null, b.base) };
  return { ok: true };
});

export const DELETE = route<{ tid: string }>(async (_req, { tid }) => {
  const u = await requireUser();
  await deleteTunnel(u.id, tid);
  return { ok: true };
});
