import { z } from "zod";
import { updateTunnel, deleteTunnel, setTunnelSubdomain, setTunnelBlocked } from "@aude/core/tunnels";
import { route, requireUser, body } from "@/lib/http";

const S = z.object({
  name: z.string().trim().min(1).max(30).optional(),
  localPort: z.number().int().min(1).max(65535).optional(),
  subdomain: z.string().trim().min(3).max(32).optional(),
  base: z.string().max(60).optional(),
  blockedIps: z.array(z.string().max(64)).max(500).optional(),
});

export const PATCH = route<{ tid: string }>(async (req, { tid }) => {
  const u = await requireUser();
  const b = await body(req, S);
  await updateTunnel(u.id, tid, b);
  const out: Record<string, unknown> = { ok: true };
  if (b.subdomain) out.subdomain = await setTunnelSubdomain(u.id, tid, b.subdomain, b.base);
  if (b.blockedIps) out.blockedIps = await setTunnelBlocked(u.id, tid, b.blockedIps);
  return out;
});

export const DELETE = route<{ tid: string }>(async (_req, { tid }) => {
  const u = await requireUser();
  await deleteTunnel(u.id, tid);
  return { ok: true };
});
