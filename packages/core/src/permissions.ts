// 서버 멤버 역할별 권한
import { db, t, eq, and } from "@aude/db";

export type MemberRole = "OWNER" | "ADMIN" | "MODERATOR" | "DEVELOPER" | "VIEWER";

export type Permission =
  | "view" | "console.read" | "console.write" | "power" | "files.read" | "files.write"
  | "backups" | "schedules" | "startup" | "network" | "players" | "plugins" | "members"
  | "settings" | "deploy" | "danger" | "billing" | "ai";

const MATRIX: Record<MemberRole, Permission[] | "*"> = {
  OWNER: "*",
  ADMIN: ["view", "console.read", "console.write", "power", "files.read", "files.write", "backups", "schedules", "startup", "network", "players", "plugins", "members", "settings", "deploy", "ai"],
  MODERATOR: ["view", "console.read", "console.write", "power", "players", "files.read"],
  DEVELOPER: ["view", "console.read", "console.write", "power", "files.read", "files.write", "deploy", "startup", "schedules", "plugins", "ai"],
  VIEWER: ["view", "console.read"],
};

export function can(role: MemberRole, perm: Permission): boolean {
  const m = MATRIX[role];
  return m === "*" || m.includes(perm);
}

export type ServerAccess = { server: typeof t.servers.$inferSelect; role: MemberRole; isStaff: boolean };

/** 사용자의 서버 접근 정보. 소유자=OWNER, 사이트 관리자=OWNER 와 동일 권한 */
export async function getServerAccess(serverId: string, user: { id: string; role: "USER" | "ADMIN" }): Promise<ServerAccess | null> {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!server || server.status === "DELETED") return null;
  if (server.ownerId === user.id) return { server, role: "OWNER", isStaff: false };
  if (user.role === "ADMIN") return { server, role: "OWNER", isStaff: true };
  const m = await db.query.serverMembers.findFirst({ where: and(eq(t.serverMembers.serverId, serverId), eq(t.serverMembers.userId, user.id)) });
  if (!m) return null;
  return { server, role: m.role, isStaff: false };
}

// 관리자 영역 권한 (AdminRole 분리)
export type AdminArea = "billing" | "servers" | "support" | "discord" | "content" | "users" | "nodes" | "promo" | "settings";

export async function hasAdminArea(user: { id: string; role: "USER" | "ADMIN" }, area: AdminArea): Promise<boolean> {
  if (user.role !== "ADMIN") return false;
  const assigned = await db.select().from(t.adminRoleAssignments).where(eq(t.adminRoleAssignments.userId, user.id));
  if (assigned.length === 0) return true; // 영역 지정이 없으면 전체 관리자
  return assigned.some((a) => a.area === "all" || a.area === area);
}
