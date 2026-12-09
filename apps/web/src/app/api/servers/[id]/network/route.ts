import { db, t, eq } from "@aude/db";
import { pteroClient } from "@aude/core/pterodactyl";
import { logActivity } from "@aude/core/activity";
import { defaultHost } from "@aude/core/domains";
import { gatewaysActive } from "@aude/core/shield";
import { purposeHost } from "@aude/core/shieldEdge";
import { route, requireServer } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "network");
  const domains = await db.select().from(t.domains).where(eq(t.domains.serverId, id));
  const allocations = a.server.backend === "PTERODACTYL" ? await pteroClient.allocations(a.server.pteroIdentifier!) : [];
  const node = a.server.nodeId ? await db.query.nodes.findFirst({ where: eq(t.nodes.id, a.server.nodeId) }) : null;
  return { allocations, domains, connectHost: a.server.category !== "APP" && (await gatewaysActive().catch(() => false)) ? purposeHost(a.server.category) : defaultHost(node), publicIp: node?.publicIp ?? null, lxcIp: a.server.lxcIp, dedicatedIp: a.server.dedicatedIp, portStart: a.server.portStart, portCount: a.server.portCount, baseDomain: process.env.SUBDOMAIN_BASE ?? null, cnameTarget: process.env.CF_SAAS_CNAME_TARGET ?? null };
});

export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "network");
  const r = await pteroClient.assignAllocation(a.server.pteroIdentifier!);
  await logActivity({ serverId: id, userId: a.user.id, action: "network.allocation_add", meta: { port: r.port } });
  return r;
});
