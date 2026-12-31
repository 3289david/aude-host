// 서버 멤버 역할별 권한
import { db, t, eq, and, ne, or, inArray } from "@aude/db";
import { serverRoleOf } from "./workspaces";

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

/** 높은 역할부터 */
const ORDER: MemberRole[] = ["OWNER", "ADMIN", "DEVELOPER", "MODERATOR", "VIEWER"];

export function can(role: MemberRole, perm: Permission): boolean {
  const m = MATRIX[role];
  return m === "*" || m.includes(perm);
}

export type ServerAccess = { server: typeof t.servers.$inferSelect; role: MemberRole; isStaff: boolean };

/** 사용자의 서버 접근 정보. 소유자=OWNER, 사이트 관리자(서버 영역)=OWNER 와 동일 권한 */
export async function getServerAccess(serverId: string, user: { id: string; role: "USER" | "ADMIN" }): Promise<ServerAccess | null> {
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!server || server.status === "DELETED") return null;
  if (server.ownerId === user.id) return { server, role: "OWNER", isStaff: false };
  if (user.role === "ADMIN" && (await hasAdminArea(user, "servers"))) return { server, role: "OWNER", isStaff: true };
  const m = await db.query.serverMembers.findFirst({ where: and(eq(t.serverMembers.serverId, serverId), eq(t.serverMembers.userId, user.id)) });
  // 워크스페이스 서버: 워크스페이스 역할대로 (서버 멤버 역할과 둘 다 있으면 높은 쪽)
  let wsRole: MemberRole | null = null;
  if (server.workspaceId) {
    const wm = await db.query.workspaceMembers.findFirst({ where: and(eq(t.workspaceMembers.workspaceId, server.workspaceId), eq(t.workspaceMembers.userId, user.id)) });
    if (wm) wsRole = serverRoleOf(wm.role);
  }
  const roles = [m?.role, wsRole].filter((r): r is MemberRole => !!r);
  if (!roles.length) return null;
  const best = roles.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0]!;
  return { server, role: best, isStaff: false };
}

/** 이 사람이 볼 수 있는 서버 모두: 내 것 · 초대받은 것 · 워크스페이스 것 */
export async function serversFor(userId: string) {
  const mine = db.select({ id: t.serverMembers.serverId }).from(t.serverMembers).where(eq(t.serverMembers.userId, userId));
  const ws = db.select({ id: t.workspaceMembers.workspaceId }).from(t.workspaceMembers).where(eq(t.workspaceMembers.userId, userId));
  return db.select().from(t.servers).where(and(ne(t.servers.status, "DELETED"), or(eq(t.servers.ownerId, userId), inArray(t.servers.id, mine), inArray(t.servers.workspaceId, ws)))).orderBy(t.servers.createdAt);
}

// 관리자 영역 권한 (AdminRole 분리)
export type AdminArea = "billing" | "servers" | "support" | "discord" | "content" | "users" | "nodes" | "promo" | "settings";

/** 영역 제한이 없는 전체 관리자인지 (관리자 만들기 같은 일은 이 사람만) */
export async function isFullAdmin(user: { id: string; role: "USER" | "ADMIN" }): Promise<boolean> {
  if (user.role !== "ADMIN") return false;
  const assigned = await db.select().from(t.adminRoleAssignments).where(eq(t.adminRoleAssignments.userId, user.id));
  return assigned.length === 0 || assigned.some((a) => a.area === "all");
}
export async function hasAdminArea(user: { id: string; role: "USER" | "ADMIN" }, area: AdminArea): Promise<boolean> {
  if (user.role !== "ADMIN") return false;
  const assigned = await db.select().from(t.adminRoleAssignments).where(eq(t.adminRoleAssignments.userId, user.id));
  if (assigned.length === 0) return true; // 영역 지정이 없으면 전체 관리자
  return assigned.some((a) => a.area === "all" || a.area === area);
}
