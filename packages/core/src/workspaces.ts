// 워크스페이스: 팀 · 회사가 서버 · 도메인을 함께 관리하는 곳.
// 역할: OWNER(모든 것) · ADMIN(멤버 · 서버 · 설정) · MEMBER(서버 관리) · BILLING(결제 · 보기) · VIEWER(보기만)
// 보안 정책: IP 허용 목록, 2단계 인증 필수, SSO 필수 (sso.ts). 모든 중요한 일은 감사 기록(workspace_audit)에 남는다.
import { isIP } from "node:net";
import { isNull, db, t, eq, and, gt, lt, lte, inArray, desc, count, ne, sql } from "@aude/db";
import type { WorkspaceRole } from "@aude/db/schema";
import { randomToken, sha256, encrypt, decrypt, hmacSha256Hex } from "./security";
import { assertPublicUrl } from "./netGuard";
import { sendMail, button, facts, escapeHtml as esc } from "./mail";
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
  const [row] = await db.insert(t.workspaceAudit).values({ workspaceId, actorId, action, target: opts.target ?? null, meta: opts.meta ?? null, ip: opts.ip ?? null }).returning({ id: t.workspaceAudit.id, at: t.workspaceAudit.createdAt }).catch(() => [] as { id: string; at: Date }[]);
  if (!row) return;
  const event = { id: row.id, action, actorId, target: opts.target ?? null, meta: opts.meta ?? null, ip: opts.ip ?? null, at: row.at.toISOString() };
  void queueAuditHooks(workspaceId, event).catch((e) => console.error("[audit hooks]", e));
  void securityAlert(workspaceId, event).catch((e) => console.error("[audit alert]", e));
}

// ───── 보안 알림 (기업): 중요한 변경을 소유자 · 관리자에게 메일로 ─────
const ALERT: Record<string, string> = {
  "owner.transferred": "소유권을 넘겼어요", "member.role": "멤버 역할을 바꿨어요", "member.removed": "멤버를 내보냈어요", "policy.updated": "보안 정책을 바꿨어요",
  "sso.updated": "회사 SSO 설정을 바꿨어요", "sso.roles_updated": "SSO 역할 매핑을 바꿨어요", "sso.auto_join": "회사 도메인 자동 가입을 바꿨어요",
  "scim.token_rotated": "SCIM 토큰을 새로 만들었어요", "scim.disabled": "SCIM 을 껐어요", "webhook.added": "감사 기록 웹훅을 넣었어요", "webhook.removed": "감사 기록 웹훅을 지웠어요",
  "token.created": "회사 API 토큰을 만들었어요", "token.revoked": "회사 API 토큰을 지웠어요", "app.secret": "서비스 로그인 비밀 키를 새로 만들었어요", "plan.changed": "요금제가 바뀌었어요",
};
async function securityAlert(workspaceId: string, e: { id: string; action: string; actorId: string | null; target: string | null; meta: Record<string, unknown> | null; ip: string | null; at: string }) {
  const label = ALERT[e.action];
  if (!label) return;
  if (e.action === "member.role" && !["ADMIN", "OWNER"].includes(String(e.meta?.to)) && !["ADMIN", "OWNER"].includes(String(e.meta?.from))) return; // 관리 권한이 바뀔 때만
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, workspaceId) });
  if (!ws || ws.plan !== "ENTERPRISE" || !ws.securityAlerts) return;
  const to = await db.select({ id: t.users.id, email: t.users.email }).from(t.workspaceMembers).innerJoin(t.users, eq(t.users.id, t.workspaceMembers.userId))
    .where(and(eq(t.workspaceMembers.workspaceId, workspaceId), inArray(t.workspaceMembers.role, ["OWNER", "ADMIN"])));
  const actor = e.actorId ? await db.query.users.findFirst({ where: eq(t.users.id, e.actorId), columns: { name: true, email: true } }) : null;
  const who = actor ? `${esc(actor.name)} (${esc(actor.email)})` : "시스템";
  const when = new Date(e.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
  const html = `<p><b>${esc(ws.name)}</b> 워크스페이스에서 ${who}님이 ${label}.</p>${facts([["시각", when], ...(e.ip ? [["IP", esc(e.ip)] as [string, string]] : [])])}<p>직접 한 일이 아니라면 바로 확인해 주세요.</p>${button(businessDashUrl(`/workspaces/${workspaceId}`), "감사 기록 보기")}`;
  for (const r of to) if (r.id !== e.actorId) await sendMail(r.email, `[보안 알림] ${ws.name}: ${label}`, html, { art: "secure" }).catch(() => undefined);
}

// ───── 기업 요금제 ─────
export const ENTERPRISE_ONLY = "기업 기능이에요. 워크스페이스 화면의 \"기업으로 업그레이드\"에서 무료 체험을 시작하거나 도입 문의를 남겨 주세요.";
export async function isEnterprise(workspaceId: string) {
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, workspaceId), columns: { plan: true } });
  return ws?.plan === "ENTERPRISE";
}
export async function requireEnterprise(workspaceId: string) {
  if (!(await isEnterprise(workspaceId))) throw new Error(ENTERPRISE_ONLY);
}
export const TRIAL_DAYS = 14;
/** 팀 워크스페이스를 14일 동안 기업으로 (워크스페이스마다 한 번) */
export async function startTrial(workspaceId: string, actor: { id: string }, ip?: string) {
  const { ws } = await wsAccess(workspaceId, actor, "ADMIN");
  if (ws.personal) throw new Error("팀 워크스페이스에서만 쓸 수 있어요.");
  if (ws.plan === "ENTERPRISE") throw new Error("이미 기업 기능을 쓰고 있어요.");
  const endsAt = new Date(Date.now() + TRIAL_DAYS * 86400_000);
  const [ok] = await db.update(t.workspaces).set({ plan: "ENTERPRISE", trialEndsAt: endsAt, trialUsedAt: new Date() })
    .where(and(eq(t.workspaces.id, workspaceId), eq(t.workspaces.plan, "TEAM"), isNull(t.workspaces.trialUsedAt))).returning({ id: t.workspaces.id });
  if (!ok) throw new Error("무료 체험은 워크스페이스마다 한 번만 쓸 수 있어요.");
  await audit(workspaceId, actor.id, "plan.trial_started", { meta: { endsAt: endsAt.toISOString() }, ip });
  return { endsAt };
}

/** 체험이 끝난 워크스페이스를 팀으로 되돌린다. 설정은 남겨 두고, 다시 기업이 되면 그대로 쓴다 */
export async function endTrials() {
  const gone = await db.update(t.workspaces).set({ plan: "TEAM", trialEndsAt: null, ssoEnforced: false, ipAllowlist: [], sessionMaxHours: null, sessionIdleMinutes: null })
    .where(and(eq(t.workspaces.plan, "ENTERPRISE"), lt(t.workspaces.trialEndsAt, new Date()))).returning({ id: t.workspaces.id, name: t.workspaces.name, ownerId: t.workspaces.ownerId });
  for (const w of gone) {
    await audit(w.id, null, "plan.trial_ended");
    const o = await db.query.users.findFirst({ where: eq(t.users.id, w.ownerId), columns: { email: true } });
    if (o) await sendMail(o.email, "기업 기능 체험이 끝났어요", `<p><b>${esc(w.name)}</b> 워크스페이스의 기업 기능 체험이 끝나서 팀 요금제로 돌아왔어요. 설정은 그대로 남아 있어서, 계약하면 바로 다시 켜져요.</p>${button(businessDashUrl("/about/business#contact"), "도입 문의하기")}`, { art: "team" }).catch(() => undefined);
  }
  return gone.length;
}

/** 기업 세션 정책: 이 세션이 끝나야 하는지 (로그인 유지 시간 · 자동 로그아웃). 가장 엄한 워크스페이스를 따른다 */
const policyCache = new Map<string, { at: number; max: number | null; idle: number | null }>();
export async function sessionExpired(userId: string, s: { createdAt: Date; lastSeenAt: Date | null }): Promise<boolean> {
  let p = policyCache.get(userId);
  if (!p || Date.now() - p.at > 60_000) {
    const [r] = await db.select({ max: sql<number | null>`min(${t.workspaces.sessionMaxHours})`, idle: sql<number | null>`min(${t.workspaces.sessionIdleMinutes})` })
      .from(t.workspaceMembers).innerJoin(t.workspaces, eq(t.workspaces.id, t.workspaceMembers.workspaceId))
      .where(and(eq(t.workspaceMembers.userId, userId), eq(t.workspaces.plan, "ENTERPRISE")));
    p = { at: Date.now(), max: r?.max ?? null, idle: r?.idle ?? null };
    if (policyCache.size > 20_000) policyCache.clear();
    policyCache.set(userId, p);
  }
  if (p.max && Date.now() - s.createdAt.getTime() > p.max * 3600_000) return true;
  // 마지막 사용은 5분마다 적으니 5분 여유를 둔다
  if (p.idle && Date.now() - (s.lastSeenAt ?? s.createdAt).getTime() > (p.idle + 5) * 60_000) return true;
  return false;
}

/** 기업 워크스페이스에 속한 사람인지 (인증서 로그인처럼 계정에 붙는 기업 기능) */
export async function inEnterprise(userId: string) {
  const [x] = await db.select({ id: t.workspaces.id }).from(t.workspaceMembers).innerJoin(t.workspaces, eq(t.workspaces.id, t.workspaceMembers.workspaceId))
    .where(and(eq(t.workspaceMembers.userId, userId), eq(t.workspaces.plan, "ENTERPRISE"))).limit(1);
  return !!x;
}

// ───── 감사 기록 웹훅 (기업) ─────
// 이벤트마다 보낼 일을 쌓아 두고 바로 한 번 보낸다. 실패하면 1분 · 5분 · 15분 · 1시간 · 3시간 · 6시간 · 12시간 뒤 다시 (최대 8번)
const RETRY_MIN = [1, 5, 15, 60, 180, 360, 720];
async function queueAuditHooks(workspaceId: string, event: { id: string } & Record<string, unknown>) {
  const hooks = await db.select({ id: t.workspaceWebhooks.id }).from(t.workspaceWebhooks).where(eq(t.workspaceWebhooks.workspaceId, workspaceId));
  if (!hooks.length || !(await isEnterprise(workspaceId))) return;
  const body = JSON.stringify({ type: "workspace.audit", id: event.id, workspaceId, event });
  const rows = await db.insert(t.workspaceHookDeliveries).values(hooks.map((h) => ({ hookId: h.id, eventId: event.id, body }))).returning({ id: t.workspaceHookDeliveries.id });
  for (const r of rows) await deliverHook(r.id);
}

/** 한 건 보내기. 다른 곳(웹 · 워커)이 동시에 잡지 않게 next_at 을 먼저 미룬다 */
export async function deliverHook(deliveryId: string) {
  const [d] = await db.update(t.workspaceHookDeliveries).set({ nextAt: new Date(Date.now() + 2 * 60_000) })
    .where(and(eq(t.workspaceHookDeliveries.id, deliveryId), isNull(t.workspaceHookDeliveries.deliveredAt), isNull(t.workspaceHookDeliveries.failedAt), lte(t.workspaceHookDeliveries.nextAt, new Date()))).returning();
  if (!d) return;
  const h = await db.query.workspaceWebhooks.findFirst({ where: eq(t.workspaceWebhooks.id, d.hookId) });
  if (!h) return;
  const ts = Math.floor(Date.now() / 1000), secret = decrypt(h.secret);
  const status = await assertPublicUrl(h.url).then((u) => fetch(u, {
    method: "POST", redirect: "manual", body: d.body, signal: AbortSignal.timeout(10_000),
    headers: {
      "content-type": "application/json", "user-agent": "Audest-Webhooks/1.0", "x-audest-event-id": d.eventId, "x-audest-timestamp": String(ts),
      "x-audest-signature": `sha256=${hmacSha256Hex(secret, d.body)}`,
      // v2: 시각을 같이 서명해서 오래된 요청을 다시 보내는 공격을 막을 수 있다
      "x-audest-signature-v2": `t=${ts},v1=${hmacSha256Hex(secret, `${ts}.${d.body}`)}`,
    },
  })).then((r) => r.status, () => 0);
  const ok = status >= 200 && status < 300, attempts = d.attempts + 1;
  await db.update(t.workspaceHookDeliveries).set(ok ? { attempts, lastStatus: status, deliveredAt: new Date() }
    : attempts > RETRY_MIN.length ? { attempts, lastStatus: status, failedAt: new Date() }
    : { attempts, lastStatus: status, nextAt: new Date(Date.now() + RETRY_MIN[attempts - 1]! * 60_000) }).where(eq(t.workspaceHookDeliveries.id, d.id));
  await db.update(t.workspaceWebhooks).set({ lastStatus: status, lastAt: new Date() }).where(eq(t.workspaceWebhooks.id, h.id));
}

/** 워커: 다시 보낼 차례가 된 것들 */
export async function runHookDeliveries() {
  const due = await db.select({ id: t.workspaceHookDeliveries.id }).from(t.workspaceHookDeliveries)
    .where(and(isNull(t.workspaceHookDeliveries.deliveredAt), isNull(t.workspaceHookDeliveries.failedAt), lte(t.workspaceHookDeliveries.nextAt, new Date()))).limit(100);
  for (const d of due) await deliverHook(d.id).catch((e) => console.error("[hook]", e));
  // 30일 지난 기록은 정리
  await db.delete(t.workspaceHookDeliveries).where(lt(t.workspaceHookDeliveries.createdAt, new Date(Date.now() - 30 * 86400_000)));
}

/** 시험 이벤트 보내기 */
export async function testHook(workspaceId: string, user: { id: string }, id: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  await requireEnterprise(workspaceId);
  const h = await db.query.workspaceWebhooks.findFirst({ where: and(eq(t.workspaceWebhooks.id, id), eq(t.workspaceWebhooks.workspaceId, workspaceId)) });
  if (!h) throw new Error("웹훅을 찾을 수 없어요.");
  const eventId = `test_${randomToken(8).replace(/[^A-Za-z0-9]/g, "")}`;
  const body = JSON.stringify({ type: "workspace.test", id: eventId, workspaceId, event: { id: eventId, action: "webhook.test", actorId: user.id, at: new Date().toISOString() } });
  const [d] = await db.insert(t.workspaceHookDeliveries).values({ hookId: h.id, eventId, body }).returning();
  await deliverHook(d!.id);
  const after = await db.query.workspaceHookDeliveries.findFirst({ where: eq(t.workspaceHookDeliveries.id, d!.id) });
  return { status: after?.lastStatus ?? 0, ok: !!after?.deliveredAt };
}

/** 웹훅마다 최근 보낸 기록 */
export async function hookDeliveries(workspaceId: string, user: { id: string }, id: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  const h = await db.query.workspaceWebhooks.findFirst({ where: and(eq(t.workspaceWebhooks.id, id), eq(t.workspaceWebhooks.workspaceId, workspaceId)) });
  if (!h) throw new Error("웹훅을 찾을 수 없어요.");
  return db.select({ id: t.workspaceHookDeliveries.id, eventId: t.workspaceHookDeliveries.eventId, attempts: t.workspaceHookDeliveries.attempts, lastStatus: t.workspaceHookDeliveries.lastStatus, nextAt: t.workspaceHookDeliveries.nextAt, deliveredAt: t.workspaceHookDeliveries.deliveredAt, failedAt: t.workspaceHookDeliveries.failedAt, createdAt: t.workspaceHookDeliveries.createdAt })
    .from(t.workspaceHookDeliveries).where(eq(t.workspaceHookDeliveries.hookId, id)).orderBy(desc(t.workspaceHookDeliveries.createdAt)).limit(50);
}

/** 실패한 것을 지금 다시 보내기 */
export async function retryHookDelivery(workspaceId: string, user: { id: string }, deliveryId: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  const [d] = await db.select({ id: t.workspaceHookDeliveries.id }).from(t.workspaceHookDeliveries).innerJoin(t.workspaceWebhooks, eq(t.workspaceWebhooks.id, t.workspaceHookDeliveries.hookId))
    .where(and(eq(t.workspaceHookDeliveries.id, deliveryId), eq(t.workspaceWebhooks.workspaceId, workspaceId)));
  if (!d) throw new Error("보낸 기록을 찾을 수 없어요.");
  await db.update(t.workspaceHookDeliveries).set({ failedAt: null, nextAt: new Date(0), attempts: 0 }).where(and(eq(t.workspaceHookDeliveries.id, d.id), isNull(t.workspaceHookDeliveries.deliveredAt)));
  await deliverHook(d.id);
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
  const scim = new Set((await db.select({ id: t.workspaceScimUsers.userId }).from(t.workspaceScimUsers).where(and(eq(t.workspaceScimUsers.workspaceId, workspaceId), eq(t.workspaceScimUsers.active, true)))).map((x) => x.id));
  const zones = await db.select({ id: t.dnsZones.id, name: t.dnsZones.name, status: t.dnsZones.status }).from(t.dnsZones).where(ws.personal ? and(eq(t.dnsZones.ownerId, ws.ownerId), isNull(t.dnsZones.workspaceId)) : eq(t.dnsZones.workspaceId, workspaceId));
  return {
    id: ws.id, name: ws.name, slug: ws.slug, plan: ws.plan, personal: ws.personal, role,
    policy: { ipAllowlist: ws.ipAllowlist, require2fa: ws.require2fa, ssoEnforced: ws.ssoEnforced, sessionMaxHours: ws.sessionMaxHours, sessionIdleMinutes: ws.sessionIdleMinutes, securityAlerts: ws.securityAlerts },
    trial: { endsAt: ws.trialEndsAt, used: !!ws.trialUsedAt },
    members: members.map((m) => ({ ...m, email: atLeast(role, "ADMIN") || m.id === user.id ? m.email : null, scim: scim.has(m.id) })),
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
    `<p>${esc(actor.name)}님이 Audest 워크스페이스 <b>${esc(ws.name)}</b>에 ${esc(WS_ROLE_KO[role])}(으)로 초대했어요.</p><p>7일 안에 수락해 주세요. 아직 Audest 계정이 없으면 가입한 뒤 들어올 수 있어요.</p>${button((ws.plan === "ENTERPRISE" ? businessDashUrl : appUrl)(`/workspaces/join?token=${token}`), "초대 수락하기")}`, { art: "team" }).catch(() => undefined);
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

export async function setPolicy(workspaceId: string, actor: { id: string }, p: { ipAllowlist?: string[]; require2fa?: boolean; ssoEnforced?: boolean; sessionMaxHours?: number | null; sessionIdleMinutes?: number | null; securityAlerts?: boolean }, ip?: string) {
  await wsAccess(workspaceId, actor, "ADMIN");
  // 2단계 인증 필수는 누구나, IP 제한 · SSO 필수 · 세션 정책은 기업만 (끄는 것은 언제나 된다)
  if (p.ipAllowlist?.some((x) => x.trim()) || p.ssoEnforced || p.sessionMaxHours || p.sessionIdleMinutes) await requireEnterprise(workspaceId);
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
  if (p.securityAlerts !== undefined) set.securityAlerts = p.securityAlerts;
  if (p.sessionMaxHours !== undefined) {
    if (p.sessionMaxHours !== null && (!Number.isInteger(p.sessionMaxHours) || p.sessionMaxHours < 1 || p.sessionMaxHours > 720)) throw new Error("로그인 유지 시간은 1시간에서 30일 사이로 정해 주세요.");
    set.sessionMaxHours = p.sessionMaxHours;
  }
  if (p.sessionIdleMinutes !== undefined) {
    if (p.sessionIdleMinutes !== null && (!Number.isInteger(p.sessionIdleMinutes) || p.sessionIdleMinutes < 15 || p.sessionIdleMinutes > 10080)) throw new Error("자동 로그아웃 시간은 15분에서 7일 사이로 정해 주세요.");
    set.sessionIdleMinutes = p.sessionIdleMinutes;
  }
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
