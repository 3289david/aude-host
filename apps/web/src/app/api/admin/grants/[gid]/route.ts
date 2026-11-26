import { z } from "zod";
import { db, t, eq, and, sql } from "@aude/db";
import { changePoints } from "@aude/core/points";
import { extendServer, grantExtraResources } from "@aude/core/provisioning";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, bad } from "@/lib/http";

/** 대기 승인함: 요청한 관리자와 다른 관리자가 승인 (ALLOW_SELF_GRANT=true 면 예외) */
export const POST = route<{ gid: string }>(async (req, { gid }) => {
  const u = await requireAdminArea("users");
  const { approve } = await body(req, z.object({ approve: z.boolean() }));
  const g = await db.query.pendingGrants.findFirst({ where: and(eq(t.pendingGrants.id, gid), eq(t.pendingGrants.status, "PENDING")) });
  if (!g) throw bad("대기 중인 요청이 아닙니다.");
  if (approve && g.requestedBy === u.id && process.env.ALLOW_SELF_GRANT !== "true") throw bad("본인이 요청한 지급은 다른 관리자가 승인해야 합니다.");
  if (approve) {
    const p = g.payload as Record<string, number | string>;
    switch (g.kind) {
      case "SERVER_DAYS": await extendServer(String(p.serverId), Number(p.days), u.id, `grant:${g.id}`); break;
      case "EXTRA_RESOURCE": await grantExtraResources(String(p.serverId), { memoryMb: Number(p.memoryMb ?? 0), diskMb: Number(p.diskMb ?? 0), cpuPercent: Number(p.cpuPercent ?? 0), days: Number(p.days ?? 30) }, u.id, `grant:${g.id}`); break;
      default: throw bad("알 수 없는 지급 종류");
    }
  }
  await db.update(t.pendingGrants).set({ status: approve ? "APPROVED" : "REJECTED", decidedBy: u.id }).where(eq(t.pendingGrants.id, gid));
  await logActivity({ userId: u.id, action: approve ? "admin.grant.approve" : "admin.grant.reject", meta: { gid, kind: g.kind, payload: g.payload } });
  return { ok: true };
});
