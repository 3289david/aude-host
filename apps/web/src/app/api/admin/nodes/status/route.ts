import { db, t, eq, and, ne, count } from "@aude/db";
import { ptero } from "@aude/core/pterodactyl";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async () => {
  await requireAdminArea("nodes");
  const nodes = await db.select().from(t.nodes);
  const pteroNodes = process.env.PTERO_URL ? await ptero.listNodes().catch(() => []) : [];
  const out = [];
  for (const n of nodes) {
    const [c] = await db.select({ n: count() }).from(t.servers).where(and(eq(t.servers.nodeId, n.id), ne(t.servers.status, "DELETED")));
    const pn = pteroNodes.find((p) => p.id === n.pteroNodeId);
    let agent: unknown = null;
    if (n.backend === "LXC" && n.agentUrl) agent = await fetch(`${n.agentUrl.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => ({ ok: false }));
    out.push({ id: n.id, name: n.name, location: n.location, backend: n.backend, maintenance: n.maintenance, servers: c?.n ?? 0, memoryMb: n.memoryMb, diskMb: n.diskMb, panel: pn ? { allocatedMemory: pn.allocated_resources.memory, allocatedDisk: pn.allocated_resources.disk, maintenance: pn.maintenance_mode } : null, agent });
  }
  return { nodes: out, unmappedPanelNodes: pteroNodes.filter((p) => !nodes.some((n) => n.pteroNodeId === p.id)).map((p) => ({ id: p.id, name: p.name, memory: p.memory, disk: p.disk })) };
});
