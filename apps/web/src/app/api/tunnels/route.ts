import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { listTunnels, createTunnel, TUNNEL_PLANS, TUNNEL_KINDS } from "@aude/core/tunnels";
import { route, requireUser, requireVerifiedUser, body, rateLimit } from "@/lib/http";

const has = (f: string) => existsSync(join(process.cwd(), "public", "download", f));

export const GET = route(async () => {
  const u = await requireUser();
  return { ...(await listTunnels(u.id)), plans: TUNNEL_PLANS, kinds: TUNNEL_KINDS, download: { windows: has("AudeLink.exe") ? "/download/AudeLink.exe" : null } };
});

const S = z.object({ name: z.string().trim().min(1).max(30), kind: z.enum(["http", "java", "bedrock", "tcp", "udp"]), localPort: z.number().int().min(1).max(65535).optional() });

export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  await rateLimit(`tunnel:create:${u.id}`, 10, 3600);
  return createTunnel(u.id, await body(req, S));
});
