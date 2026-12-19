import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { listPrefixes, addBlock, carve, updatePrefix, deletePrefix, listBackups, saveBackup, restoreBackup, reverseZoneOf, PURPOSES, listEdges, addEdge, deleteEdge, setBlockEdge } from "@aude/core/ipv6";
import { randomToken } from "@aude/core/security";
import { route, requireAdminArea, body } from "@/lib/http";

/** IPv6 대역 관리 (관리자) */
export const GET = route(async () => {
  await requireAdminArea("nodes");
  const prefixes = await listPrefixes();
  const nodes = await db.select({ id: t.nodes.id, name: t.nodes.name, location: t.nodes.location, backend: t.nodes.backend, ip6AgentAt: t.nodes.ip6AgentAt, ip6UpAt: t.nodes.ip6UpAt, wgEndpoint: t.nodes.wgEndpoint, hasSecret: t.nodes.agentSecret }).from(t.nodes);
  return {
    prefixes: prefixes.map((p) => ({ ...p, reverseZone: p.parentId ? null : reverseZoneOf(p.cidr) })),
    nodes: nodes.map(({ hasSecret, ...n }) => ({ ...n, hasSecret: !!hasSecret })),
    edges: await listEdges(),
    backups: await listBackups(null),
    ptrZone: process.env.IPV6_PTR_ZONE ?? null,
  };
});

export const POST = route(async (req) => {
  const u = await requireAdminArea("nodes");
  const b = await body(req, z.discriminatedUnion("do", [
    z.object({ do: z.literal("block"), cidr: z.string().max(60), label: z.string().max(40).optional() }),
    z.object({ do: z.literal("carve"), parentId: z.string(), len: z.number().int(), purpose: z.enum(PURPOSES), nodeId: z.string().nullable(), announce: z.boolean().optional(), count: z.number().int().min(1).max(64).optional(), label: z.string().max(40).optional() }),
    z.object({ do: z.literal("update"), id: z.string(), nodeId: z.string().nullable().optional(), announce: z.boolean().optional(), label: z.string().max(40).nullable().optional() }),
    z.object({ do: z.literal("delete"), id: z.string() }),
    z.object({ do: z.literal("secret"), nodeId: z.string() }),
    z.object({ do: z.literal("edge"), name: z.string().max(40), host: z.string().max(100), port: z.number().int().optional() }),
    z.object({ do: z.literal("edgeDelete"), id: z.string() }),
    z.object({ do: z.literal("blockEdge"), id: z.string(), edgeId: z.string().nullable() }),
    z.object({ do: z.literal("backup") }),
    z.object({ do: z.literal("restore"), id: z.string() }),
  ]));
  switch (b.do) {
    case "block": return addBlock(b.cidr, b.label ?? null, u.id);
    case "carve": return carve(b, u.id);
    case "update": { const { do: _d, id, ...patch } = b; return updatePrefix(id, patch, u.id); }
    case "delete": await deletePrefix(b.id, u.id); return { ok: true };
    // 에이전트 키는 만들 때 한 번만 보여 준다
    case "secret": { const secret = randomToken(32); await db.update(t.nodes).set({ agentSecret: secret }).where(eq(t.nodes.id, b.nodeId)); return { nodeId: b.nodeId, secret }; }
    case "edge": return addEdge(b, u.id);
    case "edgeDelete": await deleteEdge(b.id, u.id); return { ok: true };
    case "blockEdge": await setBlockEdge(b.id, b.edgeId, u.id); return { ok: true };
    case "backup": return saveBackup(null);
    case "restore": return { changed: await restoreBackup(null, b.id, u.id) };
  }
});
