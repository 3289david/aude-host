// 워크스페이스: 팀 · 회사가 서버 · 도메인을 함께 관리하는 곳.
// 역할: OWNER(모든 것) · ADMIN(멤버 · 서버 · 설정) · MEMBER(서버 관리) · BILLING(결제 · 보기) · VIEWER(보기만)
// 보안 정책: IP 허용 목록, 2단계 인증 필수, SSO 필수 (sso.ts). 모든 중요한 일은 감사 기록(workspace_audit)에 남는다.
import { isIP } from "node:net";
import { isNull, db, t, eq, and, gt, inArray, desc, count, ne } from "@aude/db";
import type { WorkspaceRole } from "@aude/db/schema";
import { randomToken, sha256, encrypt, decrypt, hmacSha256Hex } from "./security";
import { assertPublicUrl } from "./netGuard";
import { sendMail, button, escapeHtml as esc } from "./mail";
import { appUrl, businessDashUrl } from "./env";
import type { MemberRole } from "./permissions";

export type { WorkspaceRole };
export const WS_ROLES: WorkspaceRole[] = ["OWNER", "ADMIN", "MEMBER", "BILLING", "VIEWER"];
export const WS_ROLE_KO: Record<WorkspaceRole, string> = { OWNER: "소유자", ADMIN: "관리자", MEMBER: "멤버", BILLING: "결제 담당", VIEWER: "보기만" };
const RANK: Record<WorkspaceRole, number> = { OWNER: 5, ADMIN: 4, MEMBER: 3, BILLING: 2, VIEWER: 1 };
export const atLeast = (role: WorkspaceRole, min: WorkspaceRole) => RANK[role] >= RANK[min];

/** 워크스페이스 역할 → 서버 역할 */
export function serverRoleOf(role: WorkspaceRole): MemberRole {
  return role === "OWNER" ? "OWNER" : role === "ADMIN" ? "ADMIN" : role === "MEMBER" ? "DEVELOPER" : "VIEWER";
}

export async function audit(workspaceId: string, actorId: string | null, action: string, opts: { target?: string; meta?: Record<string, unknown>; ip?: string } = {}) {
  await db.insert(t.workspaceAudit).values({ workspaceId, actorId, action, target: opts.target ?? null, meta: opts.meta ?? null, ip: opts.ip ?? null }).catch(() => undefined);
  void sendAuditHooks(workspaceId, { action, actorId, target: opts.target ?? null, meta: opts.meta ?? null, ip: opts.ip ?? null, at: new Date().toISOString() }).catch(() => undefined);
}

// ───── 기업 요금제 ─────
export const ENTERPRISE_ONLY = "기업 고객만 쓸 수 있는 기능이에요. business.audest.kr 에서 도입 문의를 남겨 주세요.";
export async function isEnterprise(workspaceId: string) {
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, workspaceId), columns: { plan: true } });
  return ws?.plan === "ENTERPRISE";
}
export async function requireEnterprise(workspaceId: string) {
  if (!(await isEnterprise(workspaceId))) throw new Error(ENTERPRISE_ONLY);
}
/** 기업 워크스페이스에 속한 사람인지 (인증서 로그인처럼 계정에 붙는 기업 기능) */
export async function inEnterprise(userId: string) {
  const [x] = await db.select({ id: t.workspaces.id }).from(t.workspaceMembers).innerJoin(t.workspaces, eq(t.workspaces.id, t.workspaceMembers.workspaceId))
    .where(and(eq(t.workspaceMembers.userId, userId), eq(t.workspaces.plan, "ENTERPRISE"))).limit(1);
  return !!x;
}

// ───── 감사 기록 웹훅 (기업) ─────
async function sendAuditHooks(workspaceId: string, event: Record<string, unknown>) {
  const hooks = await db.select().from(t.workspaceWebhooks).where(eq(t.workspaceWebhooks.workspaceId, workspaceId));
  if (!hooks.length || !(await isEnterprise(workspaceId))) return;
  const body = JSON.stringify({ type: "workspace.audit", workspaceId, event });
  for (const h of hooks) {
    const status = await assertPublicUrl(h.url).then((u) => fetch(u, {
      method: "POST", redirect: "manual", body, signal: AbortSignal.timeout(5000),
      headers: { "content-type": "application/json", "x-audest-signature": `sha256=${hmacSha256Hex(decrypt(h.secret), body)}` },
    })).then((r) => r.status, () => 0);
    await db.update(t.workspaceWebhooks).set({ lastStatus: status, lastAt: new Date() }).where(eq(t.workspaceWebhooks.id, h.id));
  }
}
export async function listHooks(workspaceId: string, user: { id: string }) {
  await wsAccess(workspaceId, user, "ADMIN");
  return db.select({ id: t.workspaceWebhooks.id, url: t.workspaceWebhooks.url, lastStatus: t.workspaceWebhooks.lastStatus, lastAt: t.workspaceWebhooks.lastAt }).from(t.workspaceWebhooks).where(eq(t.workspaceWebhooks.workspaceId, workspaceId));
}
export async function addHook(workspaceId: string, user: { id: string }, raw: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  await requireEnterprise(workspaceId);
  if ((await listHooks(workspaceId, user)).length >= 5) throw new Error("웹훅은 5개까지 넣을 수 있어요.");
  const url = (await assertPublicUrl(raw.trim())).toString(), secret = `whs_${randomToken(24)}`;
  await db.insert(t.workspaceWebhooks).values({ workspaceId, url, secret: encrypt(secret) });
  await audit(workspaceId, user.id, "webhook.added", { target: new URL(url).hostname });
  return { secret };
}
export async function removeHook(workspaceId: string, user: { id: string }, id: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  await db.delete(t.workspaceWebhooks).where(and(eq(t.workspaceWebhooks.id, id), eq(t.workspaceWebhooks.workspaceId, workspaceId)));
  await audit(workspaceId, user.id, "webhook.removed");
}
/** 회사 도메인(SSO 에서 확인한 것)의 직원을 모든 기기에서 로그아웃시킨다 */
export async function logoutMember(workspaceId: string, actor: { id: string }, userId: string, ip?: string) {
  await wsAccess(workspaceId, actor, "ADMIN");
  await requireEnterprise(workspaceId);
  const sso = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  const [m] = await db.select({ email: t.users.email }).from(t.workspaceMembers).innerJoin(t.users, eq(t.users.id, t.workspaceMembers.userId)).where(and(eq(t.workspaceMembers.workspaceId, workspaceId), eq(t.workspaceMembers.userId, userId)));
  if (!m) throw new Error("멤버를 찾을 수 없어요.");
  if (!sso?.domainVerifiedAt || m.email.split("@")[1] !== sso.emailDomain) throw new Error("회사 도메인을 확인한 뒤, 그 도메인 이메일을 쓰는 멤버만 로그아웃시킬 수 있어요.");
  const ss = await db.delete(t.sessions).where(eq(t.sessions.userId, userId)).returning({ id: t.sessions.id });
  await (await import("./identity")).endSession(ss.map((x) => x.id));
  await audit(workspaceId, actor.id, "member.signed_out", { target: userId, ip });
}

const slugify = (name: string) => (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "team") + "-" + randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4);

export async function createWorkspace(userId: string, name: string) {
  const n = name.trim();
  if (n.length < 2 || n.length > 40) throw new Error("이름은 2~40자로 적어 주세요.");
  const mine = await db.select({ id: t.workspaces.id }).from(t.workspaces).where(and(eq(t.workspaces.ownerId, userId), eq(t.workspaces.personal, false)));
  if (mine.length >= 10) throw new Error("워크스페이스는 10개까지 만들 수 있어요.");
  const [ws] = await db.insert(t.workspaces).values({ name: n, slug: slugify(n), ownerId: userId }).returning();
  await db.insert(t.workspaceMembers).values({ workspaceId: ws!.id, userId, role: "OWNER" });
  await audit(ws!.id, userId, "workspace.created", { meta: { name: n } });
  return ws!;
}

/** 개인용 워크스페이스. 없으면 만든다 (가입한 뒤 처음 화면을 열 때) */
export async function personalWorkspace(userId: string): Promise<typeof t.workspaces.$inferSelect> {
  const find = () => db.query.workspaces.findFirst({ where: and(eq(t.workspaces.ownerId, userId), eq(t.workspaces.personal, true)) });
  const old = await find(); if (old) return old;
  const [ws] = await db.insert(t.workspaces).values({ name: "개인용", slug: `me-${randomToken(9).toLowerCase().replace(/[^a-z0-9]/g, "")}`, ownerId: userId, personal: true }).onConflictDoNothing().returning();
  if (!ws) return (await find())!; // 두 화면이 동시에 만들었다
  await db.insert(t.workspaceMembers).values({ workspaceId: ws.id, userId, role: "OWNER" }).onConflictDoNothing(); return ws;
}
/** 고르는 화면에 보여 줄 개수 */
export async function workspaceCounts(userId: string, ids: { id: string; personal: boolean }[]) {
  return Promise.all(ids.map(async (w) => {
    const [[a], [b], [c]] = await Promise.all([
      db.select({ n: count() }).from(t.servers).where(and(ne(t.servers.status, "DELETED"), w.personal ? and(eq(t.servers.ownerId, userId), isNull(t.servers.workspaceId)) : eq(t.servers.workspaceId, w.id))),
      db.select({ n: count() }).from(t.dnsZones).where(w.personal ? and(eq(t.dnsZones.ownerId, userId), isNull(t.dnsZones.workspaceId)) : eq(t.dnsZones.workspaceId, w.id)),
      db.select({ n: count() }).from(t.workspaceMembers).where(eq(t.workspaceMembers.workspaceId, w.id)),
    ]);
    return { id: w.id, servers: a!.n, domains: b!.n, members: c!.n };
  }));
}
/** 서버와 도메인에 적을 값. 개인용은 비워 둔다 */
export async function workspaceTarget(workspaceId: string | null | undefined, user: { id: string }, min: WorkspaceRole = "MEMBER"): Promise<string | null> {
  if (!workspaceId) return null; const { ws } = await wsAccess(workspaceId, user, min); return ws.personal ? null : ws.id;
}
/** 내가 함께 쓰는 워크스페이스 (개인용은 빼고) */
export async function myWorkspaces(userId: string) {
  const rows = await db.select({ ws: t.workspaces, role: t.workspaceMembers.role })
    .from(t.workspaceMembers).innerJoin(t.workspaces, eq(t.workspaces.id, t.workspaceMembers.workspaceId))
    .where(and(eq(t.workspaceMembers.userId, userId), eq(t.workspaces.personal, false))).orderBy(desc(t.workspaces.createdAt));
  return rows.map((r) => ({ ...r.ws, role: r.role }));
}

/** 내 역할 (멤버가 아니면 오류). min 보다 낮으면 오류 */
export async function wsAccess(workspaceId: string, user: { id: string; role?: string }, min: WorkspaceRole = "VIEWER") {
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, workspaceId) });
  if (!ws) throw new Error("워크스페이스를 찾을 수 없어요.");
  const m = await db.query.workspaceMembers.findFirst({ where: and(eq(t.workspaceMembers.workspaceId, workspaceId), eq(t.workspaceMembers.userId, user.id)) });
  const role: WorkspaceRole | null = m?.role ?? (user.role === "ADMIN" ? "OWNER" : null);
  if (!role) throw new Error("워크스페이스를 찾을 수 없어요.");
  if (!atLeast(role, min)) throw new Error(`${WS_ROLE_KO[min]} 이상만 할 수 있어요.`);
  return { ws, role };
}

export async function workspaceDetail(workspaceId: string, user: { id: string; role?: string }) {
  const { ws, role } = await wsAccess(workspaceId, user);
  const members = await db.select({ id: t.users.id, name: t.users.name, email: t.users.email, role: t.workspaceMembers.role, totp: t.users.totpEnabled, joinedAt: t.workspaceMembers.createdAt })
    .from(t.workspaceMembers).innerJoin(t.users, eq(t.users.id, t.workspaceMembers.userId)).where(eq(t.workspaceMembers.workspaceId, workspaceId));
  const invites = atLeast(role, "ADMIN") ? await db.select({ id: t.workspaceInvites.id, email: t.workspaceInvites.email, role: t.workspaceInvites.role, expiresAt: t.workspaceInvites.expiresAt })
    .from(t.workspaceInvites).where(and(eq(t.workspaceInvites.workspaceId, workspaceId))) : [];
  const servers = await db.select({ id: t.servers.id, name: t.servers.name, category: t.servers.category, status: t.servers.status, ownerId: t.servers.ownerId, expiresAt: t.servers.expiresAt })
    .from(t.servers).where(ws.personal ? and(eq(t.servers.ownerId, ws.ownerId), isNull(t.servers.workspaceId)) : eq(t.servers.workspaceId, workspaceId));
  const zones = await db.select({ id: t.dnsZones.id, name: t.dnsZones.name, status: t.dnsZones.status }).from(t.dnsZones).where(ws.personal ? and(eq(t.dnsZones.ownerId, ws.ownerId), isNull(t.dnsZones.workspaceId)) : eq(t.dnsZones.workspaceId, workspaceId));
  return {
    id: ws.id, name: ws.name, slug: ws.slug, plan: ws.plan, personal: ws.personal, role,
    policy: { ipAllowlist: ws.ipAllowlist, require2fa: ws.require2fa, ssoEnforced: ws.ssoEnforced },
    members: members.map((m) => ({ ...m, email: atLeast(role, "ADMIN") || m.id === user.id ? m.email : null })),
    invites: invites.filter((i) => i.expiresAt > new Date()),
    servers: servers.filter((s) => s.status !== "DELETED"),
    zones,
  };
}

export async function renameWorkspace(workspaceId: string, user: { id: string }, name: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  const n = name.trim();
  if (n.length < 2 || n.length > 40) throw new Error("이름은 2~40자로 적어 주세요.");
  await db.update(t.workspaces).set({ name: n }).where(eq(t.workspaces.id, workspaceId));
  await audit(workspaceId, user.id, "workspace.renamed", { meta: { name: n } });
}

/** 초대 메일. 이미 가입한 사람이면 링크로 바로 들어오고, 아니면 가입 뒤 들어온다 */
export async function inviteMember(workspaceId: string, actor: { id: string; name: string }, email: string, role: WorkspaceRole, ip?: string) {
  const { ws, role: mine } = await wsAccess(workspaceId, actor, "ADMIN");
  if (ws.personal) throw new Error("개인용은 혼자 쓰는 곳이에요. 함께 쓰려면 새 워크스페이스를 만들어 주세요.");
  if (role === "OWNER") throw new Error("소유자는 초대할 수 없어요. 들어온 뒤 소유권을 넘겨 주세요.");
  if (role === "ADMIN" && mine !== "OWNER") throw new Error("관리자는 소유자만 초대할 수 있어요.");
  const addr = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) throw new Error("이메일을 확인해 주세요.");
  const count = await db.select({ id: t.workspaceMembers.id }).from(t.workspaceMembers).where(eq(t.workspaceMembers.workspaceId, workspaceId));
  if (count.length >= (ws.plan === "ENTERPRISE" ? 500 : 50)) throw new Error("멤버 수 한도에 닿았어요.");
  const token = randomToken(32);
  await db.insert(t.workspaceInvites).values({ workspaceId, email: addr, role, tokenHash: sha256(token), invitedBy: actor.id, expiresAt: new Date(Date.now() + 7 * 86400_000) });
  await sendMail(addr, `${ws.name} 워크스페이스 초대`,
    `<p>${esc(actor.name)}님이 Audest 워크스페이스 <b>${esc(ws.name)}</b>에 ${esc(WS_ROLE_KO[role])}(으)로 초대했어요.</p><p>7일 안에 수락해 주세요. 아직 Audest 계정이 없으면 가입한 뒤 들어올 수 있어요.</p>${button((ws.plan === "ENTERPRISE" ? businessDashUrl : appUrl)(`/workspaces/join?token=${token}`), "초대 수락하기")}`).catch(() => undefined);
  await audit(workspaceId, actor.id, "member.invited", { target: addr, meta: { role }, ip });
}

export async function acceptInvite(token: string, user: { id: string; email: string }) {
  const inv = await db.query.workspaceInvites.findFirst({ where: eq(t.workspaceInvites.tokenHash, sha256(token)) });
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw new Error("만료됐거나 이미 쓴 초대예요.");
  if (inv.email !== user.email.toLowerCase()) throw new Error(`이 초대는 ${inv.email} 계정용이에요. 그 이메일로 로그인해 주세요.`);
  await db.insert(t.workspaceMembers).values({ workspaceId: inv.workspaceId, userId: user.id, role: inv.role }).onConflictDoNothing();
  await db.update(t.workspaceInvites).set({ acceptedAt: new Date() }).where(eq(t.workspaceInvites.id, inv.id));
  await audit(inv.workspaceId, user.id, "member.joined", { meta: { role: inv.role } });
  return inv.workspaceId;
}

export async function cancelInvite(workspaceId: string, actor: { id: string }, inviteId: string) {
  await wsAccess(workspaceId, actor, "ADMIN");
  await db.delete(t.workspaceInvites).where(and(eq(t.workspaceInvites.id, inviteId), eq(t.workspaceInvites.workspaceId, workspaceId)));
  await audit(workspaceId, actor.id, "invite.canceled", { target: inviteId });
}

export async function setMemberRole(workspaceId: string, actor: { id: string }, userId: string, role: WorkspaceRole, ip?: string) {
  const { ws, role: mine } = await wsAccess(workspaceId, actor, "ADMIN");
  const target = await db.query.workspaceMembers.findFirst({ where: and(eq(t.workspaceMembers.workspaceId, workspaceId), eq(t.workspaceMembers.userId, userId)) });
  if (!target) throw new Error("멤버를 찾을 수 없어요.");
  if (target.role === "OWNER") throw new Error("소유자의 역할은 바꿀 수 없어요. 소유권 넘기기를 써 주세요.");
  if (role === "OWNER") {
    // 소유권 넘기기: 소유자만, 넘기면 나는 관리자가 된다
    if (mine !== "OWNER") throw new Error("소유권은 소유자만 넘길 수 있어요.");
    await db.update(t.workspaceMembers).set({ role: "ADMIN" }).where(and(eq(t.workspaceMembers.workspaceId, workspaceId), eq(t.workspaceMembers.userId, ws.ownerId)));
    await db.update(t.workspaces).set({ ownerId: userId }).where(eq(t.workspaces.id, workspaceId));
  } else if ((role === "ADMIN" || target.role === "ADMIN") && mine !== "OWNER") throw new Error("관리자 지정 · 해제는 소유자만 할 수 있어요.");
  await db.update(t.workspaceMembers).set({ role }).where(eq(t.workspaceMembers.id, target.id));
  await audit(workspaceId, actor.id, role === "OWNER" ? "owner.transferred" : "member.role", { target: userId, meta: { from: target.role, to: role }, ip });
}

export async function removeMember(workspaceId: string, actor: { id: string }, userId: string, ip?: string) {
  const { role: mine } = await wsAccess(workspaceId, actor, userId === actor.id ? "VIEWER" : "ADMIN");
  const target = await db.query.workspaceMembers.findFirst({ where: and(eq(t.workspaceMembers.workspaceId, workspaceId), eq(t.workspaceMembers.userId, userId)) });
  if (!target) throw new Error("멤버를 찾을 수 없어요.");
  if (target.role === "OWNER") throw new Error("소유자는 나갈 수 없어요. 소유권을 먼저 넘겨 주세요.");
  if (target.role === "ADMIN" && mine !== "OWNER" && userId !== actor.id) throw new Error("관리자는 소유자만 내보낼 수 있어요.");
  await db.delete(t.workspaceMembers).where(eq(t.workspaceMembers.id, target.id));
  await audit(workspaceId, actor.id, userId === actor.id ? "member.left" : "member.removed", { target: userId, ip });
}

/** 내 서버를 워크스페이스로 옮기기 (서버 소유자 + 워크스페이스 멤버 이상). null 이면 개인으로 되돌리기 */
export async function moveServer(serverId: string, user: { id: string }, workspaceId: string | null, ip?: string) {
  const s = await db.query.servers.findFirst({ where: eq(t.servers.id, serverId) });
  if (!s || s.status === "DELETED") throw new Error("서버를 찾을 수 없어요.");
  if (s.ownerId !== user.id) throw new Error("서버 소유자만 옮길 수 있어요.");
  workspaceId = await workspaceTarget(workspaceId, user);
  const from = s.workspaceId; if (from === workspaceId) return;
  await db.update(t.servers).set({ workspaceId }).where(eq(t.servers.id, serverId));
  if (from) await audit(from, user.id, "server.removed", { target: serverId, meta: { name: s.name }, ip });
  if (workspaceId) await audit(workspaceId, user.id, "server.added", { target: serverId, meta: { name: s.name }, ip });
}

/** 팀은 최근 30일, 기업은 1년 */
export async function auditLog(workspaceId: string, user: { id: string }, limit = 200) {
  const { ws } = await wsAccess(workspaceId, user, "ADMIN");
  const since = new Date(Date.now() - (ws.plan === "ENTERPRISE" ? 365 : 30) * 86400_000);
  return db.select({ id: t.workspaceAudit.id, action: t.workspaceAudit.action, target: t.workspaceAudit.target, meta: t.workspaceAudit.meta, ip: t.workspaceAudit.ip, createdAt: t.workspaceAudit.createdAt, actor: t.users.name })
    .from(t.workspaceAudit).leftJoin(t.users, eq(t.users.id, t.workspaceAudit.actorId))
    .where(and(eq(t.workspaceAudit.workspaceId, workspaceId), gt(t.workspaceAudit.createdAt, since))).orderBy(desc(t.workspaceAudit.createdAt)).limit(limit);
}

// ───── 보안 정책 ─────
function ipv4ToInt(ip: string) { return ip.split(".").reduce((a, b) => (a << 8) + Number(b), 0) >>> 0; }
/** "1.2.3.4" 또는 "1.2.3.0/24" (IPv6 는 정확히 같을 때만) */
export function ipAllowed(ip: string, list: string[]) {
  if (!list.length) return true;
  const v = ip.replace(/^::ffff:/, "");
  return list.some((rule) => {
    const [base, bits] = rule.split("/");
    if (!bits) return base === v;
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(v) || !/^\d+\.\d+\.\d+\.\d+$/.test(base!)) return false;
    const n = Number(bits);
    const mask = n === 0 ? 0 : (~0 << (32 - n)) >>> 0;
    return (ipv4ToInt(v) & mask) === (ipv4ToInt(base!) & mask);
  });
}
export function validRule(rule: string) {
  const [ip = "", bits] = rule.split("/");
  if (bits === undefined) return isIP(ip) !== 0;
  return isIP(ip) === 4 && /^\d{1,2}$/.test(bits) && Number(bits) <= 32;
}

export async function setPolicy(workspaceId: string, actor: { id: string }, p: { ipAllowlist?: string[]; require2fa?: boolean; ssoEnforced?: boolean }, ip?: string) {
  await wsAccess(workspaceId, actor, "ADMIN");
  // 2단계 인증 필수는 누구나, IP 제한과 SSO 필수는 기업만 (끄는 것은 언제나 된다)
  if (p.ipAllowlist?.some((x) => x.trim()) || p.ssoEnforced) await requireEnterprise(workspaceId);
  const set: Partial<typeof t.workspaces.$inferInsert> = {};
  if (p.ipAllowlist) {
    const list = [...new Set(p.ipAllowlist.map((x) => x.trim()).filter(Boolean))];
    const bad = list.find((x) => !validRule(x));
    if (bad) throw new Error(`IP 형식이 맞지 않아요: ${bad}`);
    // 지금 내 IP 가 빠지면 나도 막히니 넣게 한다
    if (list.length && ip && !ipAllowed(ip, list)) throw new Error(`지금 접속한 IP(${ip})가 목록에 없어요. 넣지 않으면 나도 관리할 수 없게 돼요.`);
    set.ipAllowlist = list.slice(0, 50);
  }
  if (p.require2fa !== undefined) set.require2fa = p.require2fa;
  if (p.ssoEnforced !== undefined) {
    if (p.ssoEnforced) {
      const sso = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
      if (!sso?.enabled) throw new Error("SSO 를 먼저 설정하고 켜 주세요.");
    }
    set.ssoEnforced = p.ssoEnforced;
  }
  await db.update(t.workspaces).set(set).where(eq(t.workspaces.id, workspaceId));
  await audit(workspaceId, actor.id, "policy.updated", { meta: p as Record<string, unknown>, ip });
}

/** 워크스페이스 서버를 다룰 때 정책 확인. 막히면 이유(한국어), 괜찮으면 null */
export async function policyBlock(workspaceId: string, user: { id: string; totpEnabled: boolean }, ip: string): Promise<string | null> {
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, workspaceId) });
  if (!ws) return null;
  if (ws.plan === "ENTERPRISE" && !ipAllowed(ip, ws.ipAllowlist)) return `"${ws.name}" 워크스페이스는 정해진 IP 에서만 관리할 수 있어요. (지금 IP: ${ip})`;
  if (ws.require2fa && !user.totpEnabled) {
    const [pk] = await db.select({ id: t.passkeys.id }).from(t.passkeys).where(eq(t.passkeys.userId, user.id)).limit(1);
    const [cert] = pk ? [pk] : await db.select({ id: t.userCerts.id }).from(t.userCerts).where(eq(t.userCerts.userId, user.id)).limit(1);
    if (!pk && !cert) return `"${ws.name}" 워크스페이스는 2단계 인증 · 패스키 · 인증서 로그인 중 하나를 켜야 관리할 수 있어요. 계정 › 보안에서 켜 주세요.`;
  }
  return null;
}

/** 내가 속한 워크스페이스들의 서버 ID (서버 목록에 함께 보여 주기) */
export async function workspaceServerIds(userId: string) {
  const ws = await db.select({ id: t.workspaceMembers.workspaceId }).from(t.workspaceMembers).where(eq(t.workspaceMembers.userId, userId));
  if (!ws.length) return [];
  const rows = await db.select({ id: t.servers.id }).from(t.servers).where(inArray(t.servers.workspaceId, ws.map((w) => w.id)));
  return rows.map((r) => r.id);
}

/** IP 를 알 수 없는 곳(문자 · 디스코드)에서 워크스페이스 서버를 다룰 때. 막히면 이유 */
export async function remoteBlock(workspaceId: string | null, user: { id: string; totpEnabled: boolean }): Promise<string | null> {
  if (!workspaceId) return null;
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, workspaceId) });
  if (ws?.plan === "ENTERPRISE" && ws.ipAllowlist.length) return "회사 정책으로 이 서버는 정해진 IP 에서만 관리할 수 있어요.";
  return policyBlock(workspaceId, user, "0.0.0.0");
}
