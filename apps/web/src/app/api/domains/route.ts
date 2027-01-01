import { db, t, eq, and, ne, inArray } from "@aude/db";
import { can } from "@aude/core/permissions";
import { baseFor } from "@aude/core/cloudflare";
import { connectKind, connectTarget, connectAddress, plannedRecords, defaultAddress, MAX_SUBDOMAINS } from "@aude/core/domains";
import { route, requireUser } from "@/lib/http";

/** 도메인 화면: 내가 주소를 관리할 수 있는 서버들과 연결된 주소 */
export const GET = route(async () => {
  const u = await requireUser();
  const members = await db.select({ serverId: t.serverMembers.serverId, role: t.serverMembers.role }).from(t.serverMembers).where(eq(t.serverMembers.userId, u.id));
  const roles = new Map(members.filter((m) => can(m.role, "network")).map((m) => [m.serverId, m.role]));
  const ids = [...roles.keys()];
  const servers = ids.length ? await db.query.servers.findMany({ where: and(inArray(t.servers.id, ids), ne(t.servers.status, "DELETED")), with: { domains: true } }) : [];

  let used = 0;
  const list = await Promise.all(servers.map(async (s) => {
    if (s.ownerId === u.id) used += s.domains.filter((d) => d.type === "SUBDOMAIN").length;
    const kind = await connectKind(s);
    const target = await connectTarget(s, kind).catch(() => null);
    return {
      id: s.id, name: s.name, category: s.category, base: baseFor(s.category), status: s.status, kind,
      endpoint: target ? (target.port ? `${target.ip}:${target.port}` : target.ip) : null,
      defaultAddress: await defaultAddress(s),
      domains: s.domains.map((d) => ({
        id: d.id, type: d.type, hostname: d.hostname, verified: d.verified,
        address: target ? connectAddress(kind, d.hostname, target.port) : d.hostname,
        // 내 도메인이 아직 연결 전이면 넣어야 할 레코드를 보여준다
        records: d.type === "CUSTOM" && !d.verified && target && kind !== "web" ? plannedRecords(kind, d.hostname, target.ip, target.port, target.cname) : [],
      })),
    };
  }));
  return { servers: list, bases: list.length ? [...new Set(list.map((s) => s.base))] : [baseFor("MINECRAFT")], used, limit: MAX_SUBDOMAINS };
});
