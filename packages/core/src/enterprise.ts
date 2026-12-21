// 기업 워크스페이스 운영 기능
// - 회사 API 토큰: 사람이 아니라 회사로 움직인다. 만든 직원이 나가도 계속 동작하고, 그 워크스페이스 서버만 다룬다. 만료일 필수
// - 감사 기록 검색 · 내보내기 (기간 · 사람 · 종류 · 검색어)
// - 접근 권한 보고서: 누가 어떤 역할이고, 2단계 인증 · 마지막 로그인 · 관리 방식(SSO · SCIM)
// - 회사 도메인 자동 가입: 확인한 도메인 이메일로 로그인하면 기본 역할로 들어온다
import { db, t, eq, and, gt, lt, desc, ilike, or, sql, type SQL } from "@aude/db";
import { randomToken, sha256 } from "./security";
import { wsAccess, audit, requireEnterprise, isEnterprise } from "./workspaces";

// ───── 회사 API 토큰 ─────
export const WS_TOKEN_SCOPES = ["servers:read", "servers:power", "servers:console", "servers:backup", "servers:deploy", "domains:read", "domains:write", "usage:read"] as const;
export type WsTokenScope = (typeof WS_TOKEN_SCOPES)[number];
const EXPIRY_DAYS = [30, 90, 180, 365];

export async function listWsTokens(workspaceId: string, user: { id: string }) {
  await wsAccess(workspaceId, user, "ADMIN");
  return db.select({ id: t.apiTokens.id, name: t.apiTokens.name, prefix: t.apiTokens.prefix, scopes: t.apiTokens.scopes, lastUsedAt: t.apiTokens.lastUsedAt, expiresAt: t.apiTokens.expiresAt, createdAt: t.apiTokens.createdAt, createdBy: t.users.name })
    .from(t.apiTokens).leftJoin(t.users, eq(t.users.id, t.apiTokens.userId)).where(eq(t.apiTokens.workspaceId, workspaceId)).orderBy(desc(t.apiTokens.createdAt));
}

export async function createWsToken(workspaceId: string, user: { id: string }, p: { name: string; scopes: WsTokenScope[]; days: number }, ip?: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  await requireEnterprise(workspaceId);
  const name = p.name.trim().slice(0, 50);
  if (!name) throw new Error("토큰 이름을 적어 주세요.");
  if (!p.scopes.length || p.scopes.some((x) => !WS_TOKEN_SCOPES.includes(x))) throw new Error("권한을 하나 이상 골라 주세요.");
  if (!EXPIRY_DAYS.includes(p.days)) throw new Error("만료 기간을 골라 주세요.");
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(t.apiTokens).where(eq(t.apiTokens.workspaceId, workspaceId));
  if ((n?.n ?? 0) >= 50) throw new Error("회사 토큰은 50개까지 만들 수 있어요.");
  const token = `aude_${randomToken(30)}`;
  const [row] = await db.insert(t.apiTokens).values({ name, prefix: token.slice(0, 10), tokenHash: sha256(token), userId: user.id, workspaceId, scopes: [...new Set(p.scopes)], expiresAt: new Date(Date.now() + p.days * 86400_000) }).returning({ id: t.apiTokens.id });
  await audit(workspaceId, user.id, "token.created", { target: row!.id, meta: { name, scopes: p.scopes, days: p.days }, ip });
  return { token };
}

export async function revokeWsToken(workspaceId: string, user: { id: string }, id: string, ip?: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  const gone = await db.delete(t.apiTokens).where(and(eq(t.apiTokens.id, id), eq(t.apiTokens.workspaceId, workspaceId))).returning({ name: t.apiTokens.name });
  if (!gone.length) throw new Error("토큰을 찾을 수 없어요.");
  await audit(workspaceId, user.id, "token.revoked", { target: id, meta: { name: gone[0]!.name }, ip });
}

/** 공개 API 에서: 회사 토큰이면 워크스페이스 소유자로 움직인다 (권한 확인 · IP 정책은 그대로 적용) */
export async function wsTokenActor(workspaceId: string) {
  if (!(await isEnterprise(workspaceId))) return null;
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, workspaceId) });
  if (!ws) return null;
  const owner = await db.query.users.findFirst({ where: eq(t.users.id, ws.ownerId) });
  return owner && !owner.banned ? { ws, owner } : null;
}

// ───── 감사 기록 검색 ─────
export type AuditFilter = { from?: string; to?: string; actor?: string; kind?: string; q?: string; before?: string; limit?: number };
const KINDS: Record<string, string[]> = {
  member: ["member.", "invite.", "owner."], login: ["sso.login", "saml.login", "member.joined_sso", "member.joined_domain", "member.signed_out"],
  security: ["policy.", "sso.", "scim.", "webhook.", "token.", "plan."], server: ["server."], domain: ["zone."], app: ["app."],
};

export async function searchAudit(workspaceId: string, user: { id: string }, f: AuditFilter) {
  const { ws } = await wsAccess(workspaceId, user, "ADMIN");
  const keep = new Date(Date.now() - (ws.plan === "ENTERPRISE" ? 365 : 30) * 86400_000);
  const from = f.from ? new Date(f.from) : keep;
  const conds: SQL[] = [eq(t.workspaceAudit.workspaceId, workspaceId), gt(t.workspaceAudit.createdAt, from < keep || isNaN(+from) ? keep : from)];
  if (f.to && !isNaN(+new Date(f.to))) conds.push(lt(t.workspaceAudit.createdAt, new Date(f.to)));
  if (f.before && !isNaN(+new Date(f.before))) conds.push(lt(t.workspaceAudit.createdAt, new Date(f.before)));
  if (f.actor) conds.push(eq(t.workspaceAudit.actorId, f.actor));
  if (f.kind && KINDS[f.kind]) conds.push(or(...KINDS[f.kind]!.map((k) => k.endsWith(".") ? ilike(t.workspaceAudit.action, `${k}%`) : eq(t.workspaceAudit.action, k)))!);
  if (f.q?.trim()) {
    const q = `%${f.q.trim().replace(/[%_\\]/g, (c) => `\\${c}`).slice(0, 100)}%`;
    conds.push(or(ilike(t.workspaceAudit.action, q), ilike(t.workspaceAudit.target, q), ilike(t.workspaceAudit.ip, q), sql`${t.workspaceAudit.meta}::text ilike ${q}`, ilike(t.users.name, q), ilike(t.users.email, q))!);
  }
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 10_000);
  const rows = await db.select({ id: t.workspaceAudit.id, action: t.workspaceAudit.action, target: t.workspaceAudit.target, meta: t.workspaceAudit.meta, ip: t.workspaceAudit.ip, createdAt: t.workspaceAudit.createdAt, actorId: t.workspaceAudit.actorId, actor: t.users.name, actorEmail: t.users.email })
    .from(t.workspaceAudit).leftJoin(t.users, eq(t.users.id, t.workspaceAudit.actorId)).where(and(...conds)).orderBy(desc(t.workspaceAudit.createdAt)).limit(limit + 1);
  return { rows: rows.slice(0, limit), more: rows.length > limit, keepDays: ws.plan === "ENTERPRISE" ? 365 : 30 };
}

// ───── 접근 권한 보고서 ─────
export async function accessReport(workspaceId: string, user: { id: string }) {
  await wsAccess(workspaceId, user, "ADMIN");
  await requireEnterprise(workspaceId);
  const sso = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  const rows = await db.select({
    id: t.users.id, name: t.users.name, email: t.users.email, role: t.workspaceMembers.role, joinedAt: t.workspaceMembers.createdAt, totp: t.users.totpEnabled,
    passkeys: sql<number>`(select count(*)::int from passkeys p where p.user_id = ${t.users.id})`,
    certs: sql<number>`(select count(*)::int from user_certs c where c.user_id = ${t.users.id})`,
    lastLogin: sql<Date | null>`(select max(l.created_at) from login_events l where l.user_id = ${t.users.id})`,
    lastMethod: sql<string | null>`(select l.method from login_events l where l.user_id = ${t.users.id} order by l.created_at desc limit 1)`,
    scim: sql<boolean>`exists(select 1 from workspace_scim_users s where s.workspace_id = ${workspaceId} and s.user_id = ${t.users.id} and s.active)`,
  }).from(t.workspaceMembers).innerJoin(t.users, eq(t.users.id, t.workspaceMembers.userId)).where(eq(t.workspaceMembers.workspaceId, workspaceId));
  return rows.map((r) => ({ ...r, companyDomain: !!sso?.domainVerifiedAt && r.email.endsWith(`@${sso.emailDomain}`), mfa: r.totp || r.passkeys > 0 || r.certs > 0 }));
}

// ───── 회사 도메인 자동 가입 ─────
export async function setAutoJoin(workspaceId: string, user: { id: string }, on: boolean, ip?: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  if (on) await requireEnterprise(workspaceId);
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  if (!s?.domainVerifiedAt) throw new Error("회사 SSO 에서 회사 도메인을 먼저 확인해 주세요.");
  await db.update(t.workspaceSso).set({ autoJoin: on }).where(eq(t.workspaceSso.workspaceId, workspaceId));
  await audit(workspaceId, user.id, "sso.auto_join", { meta: { enabled: on, domain: s.emailDomain }, ip });
}

/** 로그인할 때: 이메일을 확인한 회사 도메인 사람을 그 워크스페이스에 넣는다 */
export async function domainJoin(user: { id: string; email: string; emailVerifiedAt: Date | null; banned?: boolean }) {
  if (!user.emailVerifiedAt || user.banned) return;
  const domain = user.email.toLowerCase().split("@")[1];
  if (!domain) return;
  const s = await db.query.workspaceSso.findFirst({ where: and(eq(t.workspaceSso.emailDomain, domain), eq(t.workspaceSso.autoJoin, true)) });
  if (!s?.domainVerifiedAt || !(await isEnterprise(s.workspaceId))) return;
  const off = await db.query.workspaceScimUsers.findFirst({ where: and(eq(t.workspaceScimUsers.workspaceId, s.workspaceId), eq(t.workspaceScimUsers.userId, user.id), eq(t.workspaceScimUsers.active, false)) });
  if (off) return; // 회사에서 사용 중지한 사람
  const added = await db.insert(t.workspaceMembers).values({ workspaceId: s.workspaceId, userId: user.id, role: s.defaultRole }).onConflictDoNothing().returning({ id: t.workspaceMembers.id });
  if (added.length) await audit(s.workspaceId, user.id, "member.joined_domain", { meta: { role: s.defaultRole } });
}

/** 만료된 토큰 정리 (워커) */
export async function cleanExpiredTokens() {
  await db.delete(t.apiTokens).where(and(lt(t.apiTokens.expiresAt, new Date(Date.now() - 30 * 86400_000))));
}
