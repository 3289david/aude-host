// SCIM 2.0 (RFC 7643 · 7644): 회사 계정 시스템(Okta · Microsoft Entra ID · OneLogin 등)이
// 직원을 워크스페이스에 자동으로 넣고, 퇴사하면 빼고 모든 기기에서 로그아웃시킨다.
// - 토큰은 워크스페이스마다 하나 (해시만 저장). 기업 워크스페이스에서만 동작
// - 회사 도메인(SSO 에서 DNS 로 확인한 것) 이메일만 만들 수 있다. 남의 계정을 끌어오지 못하게
// - active=false 나 DELETE 면 멤버에서 빠지고 세션이 모두 끝난다. 소유자는 건드리지 않는다
import { db, t, eq, and, inArray, sql } from "@aude/db";
import type { WorkspaceRole } from "@aude/db/schema";
import { randomToken, sha256 } from "./security";
import { wsAccess, audit, requireEnterprise, isEnterprise } from "./workspaces";
import { apiUrl, appUrl } from "./env";

export const SCIM_USER = "urn:ietf:params:scim:schemas:core:2.0:User";
const LIST = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
const ERROR = "urn:ietf:params:scim:api:messages:2.0:Error";
const PATCH_OP = "urn:ietf:params:scim:api:messages:2.0:PatchOp";

export class ScimError extends Error {
  constructor(public status: number, message: string, public scimType?: string) { super(message); }
  body() { return { schemas: [ERROR], status: String(this.status), detail: this.message, ...(this.scimType ? { scimType: this.scimType } : {}) }; }
}

export const scimBase = () => apiUrl("/scim/v2");

// ───── 관리 화면 ─────
export async function scimStatus(workspaceId: string, user: { id: string }) {
  await wsAccess(workspaceId, user, "ADMIN");
  const row = await db.query.workspaceScim.findFirst({ where: eq(t.workspaceScim.workspaceId, workspaceId) });
  const [n] = await db.select({ active: sql<number>`count(*) filter (where ${t.workspaceScimUsers.active})::int`, off: sql<number>`count(*) filter (where not ${t.workspaceScimUsers.active})::int` })
    .from(t.workspaceScimUsers).where(eq(t.workspaceScimUsers.workspaceId, workspaceId));
  return { baseUrl: scimBase(), on: !!row, createdAt: row?.createdAt ?? null, lastUsedAt: row?.lastUsedAt ?? null, users: n?.active ?? 0, deactivated: n?.off ?? 0 };
}

/** 새 토큰 (예전 토큰은 바로 못 쓴다). 한 번만 보여 준다 */
export async function rotateScimToken(workspaceId: string, user: { id: string }, ip?: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  await requireEnterprise(workspaceId);
  const sso = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  if (!sso?.domainVerifiedAt) throw new Error("회사 SSO 에서 회사 도메인을 먼저 확인해 주세요. SCIM 은 그 도메인 이메일만 만들어요.");
  const token = `scim_${randomToken(32)}`;
  await db.insert(t.workspaceScim).values({ workspaceId, tokenHash: sha256(token) })
    .onConflictDoUpdate({ target: t.workspaceScim.workspaceId, set: { tokenHash: sha256(token), createdAt: new Date(), lastUsedAt: null } });
  await audit(workspaceId, user.id, "scim.token_rotated", { ip });
  return { token };
}

export async function disableScim(workspaceId: string, user: { id: string }, ip?: string) {
  await wsAccess(workspaceId, user, "ADMIN");
  await db.delete(t.workspaceScim).where(eq(t.workspaceScim.workspaceId, workspaceId));
  await audit(workspaceId, user.id, "scim.disabled", { ip });
}

// ───── SCIM API ─────
export type ScimCtx = { workspaceId: string; domain: string; defaultRole: WorkspaceRole };

export async function scimAuth(header: string | null): Promise<ScimCtx> {
  const token = header?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) throw new ScimError(401, "Bearer 토큰이 필요해요.");
  const row = await db.query.workspaceScim.findFirst({ where: eq(t.workspaceScim.tokenHash, sha256(token)) });
  if (!row) throw new ScimError(401, "토큰이 맞지 않아요.");
  if (!(await isEnterprise(row.workspaceId))) throw new ScimError(403, "기업 워크스페이스에서만 쓸 수 있어요.");
  const sso = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, row.workspaceId) });
  if (!sso?.domainVerifiedAt) throw new ScimError(403, "회사 도메인을 먼저 확인해 주세요.");
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) await db.update(t.workspaceScim).set({ lastUsedAt: new Date() }).where(eq(t.workspaceScim.workspaceId, row.workspaceId));
  return { workspaceId: row.workspaceId, domain: sso.emailDomain, defaultRole: sso.defaultRole };
}

type Row = { scimId: string; userId: string; externalId: string | null; active: boolean; email: string; name: string; createdAt: Date; updatedAt: Date };

function toScim(r: Row) {
  const [given = r.name, ...rest] = r.name.split(" ");
  return {
    schemas: [SCIM_USER], id: r.userId, ...(r.externalId ? { externalId: r.externalId } : {}),
    userName: r.email, displayName: r.name, name: { formatted: r.name, givenName: given, familyName: rest.join(" ") || undefined },
    emails: [{ value: r.email, type: "work", primary: true }], active: r.active,
    meta: { resourceType: "User", created: r.createdAt.toISOString(), lastModified: r.updatedAt.toISOString(), location: `${scimBase()}/Users/${r.userId}` },
  };
}

async function rows(ctx: ScimCtx, where?: ReturnType<typeof eq>) {
  return db.select({ scimId: t.workspaceScimUsers.id, userId: t.workspaceScimUsers.userId, externalId: t.workspaceScimUsers.externalId, active: t.workspaceScimUsers.active, email: t.users.email, name: t.users.name, createdAt: t.workspaceScimUsers.createdAt, updatedAt: t.workspaceScimUsers.updatedAt })
    .from(t.workspaceScimUsers).innerJoin(t.users, eq(t.users.id, t.workspaceScimUsers.userId))
    .where(where ? and(eq(t.workspaceScimUsers.workspaceId, ctx.workspaceId), where) : eq(t.workspaceScimUsers.workspaceId, ctx.workspaceId))
    .orderBy(t.workspaceScimUsers.createdAt);
}

async function one(ctx: ScimCtx, userId: string): Promise<Row> {
  const [r] = await rows(ctx, eq(t.workspaceScimUsers.userId, userId));
  if (!r) throw new ScimError(404, "사용자를 찾을 수 없어요.");
  return r;
}

/** filter: userName eq "x" · externalId eq "x" · emails[...] 대신 emails.value eq "x" (Okta · Entra 가 쓰는 것) */
export async function listUsers(ctx: ScimCtx, q: { filter?: string | null; startIndex?: number; count?: number }) {
  let all = await rows(ctx);
  if (q.filter) {
    const m = q.filter.match(/^\s*(userName|externalId|emails(?:\.value|\[type eq "work"\]\.value)?|id)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$/i);
    if (!m) throw new ScimError(400, "지원하지 않는 filter 예요. userName eq \"...\" 형식을 써 주세요.", "invalidFilter");
    const key = m[1]!.toLowerCase(), v = m[2]!.replace(/\\(.)/g, "$1");
    all = all.filter((r) => key === "externalid" ? r.externalId === v : key === "id" ? r.userId === v : r.email.toLowerCase() === v.toLowerCase());
  }
  const start = Math.max(1, q.startIndex || 1), count = Math.min(Math.max(0, q.count ?? 100), 200);
  return { schemas: [LIST], totalResults: all.length, startIndex: start, itemsPerPage: Math.min(count, Math.max(0, all.length - start + 1)), Resources: all.slice(start - 1, start - 1 + count).map(toScim) };
}

export const getUser = async (ctx: ScimCtx, id: string) => toScim(await one(ctx, id));

type ScimUserIn = { userName?: string; externalId?: string; active?: boolean; displayName?: string; name?: { formatted?: string; givenName?: string; familyName?: string }; emails?: { value?: string; primary?: boolean }[] };
const nameOf = (u: ScimUserIn) => (u.displayName || u.name?.formatted || [u.name?.givenName, u.name?.familyName].filter(Boolean).join(" ")).trim().slice(0, 30);
const emailOf = (u: ScimUserIn) => (u.emails?.find((e) => e.primary)?.value ?? u.emails?.[0]?.value ?? u.userName ?? "").trim().toLowerCase();

/** 멤버로 넣거나(active) 빼고 로그아웃시키기(inactive). 소유자는 바꾸지 않는다 */
async function applyActive(ctx: ScimCtx, userId: string, active: boolean) {
  const m = await db.query.workspaceMembers.findFirst({ where: and(eq(t.workspaceMembers.workspaceId, ctx.workspaceId), eq(t.workspaceMembers.userId, userId)) });
  if (m?.role === "OWNER") { if (!active) throw new ScimError(400, "워크스페이스 소유자는 SCIM 으로 끌 수 없어요.", "mutability"); return; }
  if (active) {
    if (!m) { await db.insert(t.workspaceMembers).values({ workspaceId: ctx.workspaceId, userId, role: ctx.defaultRole }).onConflictDoNothing(); await audit(ctx.workspaceId, null, "scim.user_activated", { target: userId }); }
    return;
  }
  if (m) await db.delete(t.workspaceMembers).where(eq(t.workspaceMembers.id, m.id));
  const ss = await db.delete(t.sessions).where(eq(t.sessions.userId, userId)).returning({ id: t.sessions.id });
  await (await import("./identity")).endSession(ss.map((x) => x.id));
  await audit(ctx.workspaceId, null, "scim.user_deactivated", { target: userId, meta: { sessions: ss.length } });
}

export async function createUser(ctx: ScimCtx, input: ScimUserIn) {
  const email = emailOf(input);
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new ScimError(400, "userName 에 이메일을 넣어 주세요.", "invalidValue");
  if (email.split("@")[1] !== ctx.domain) throw new ScimError(400, `${ctx.domain} 이메일만 만들 수 있어요.`, "invalidValue");
  let u = await db.query.users.findFirst({ where: eq(t.users.email, email) });
  if (u?.banned) throw new ScimError(400, "이용이 제한된 계정이에요.", "invalidValue");
  const existing = u ? await db.query.workspaceScimUsers.findFirst({ where: and(eq(t.workspaceScimUsers.workspaceId, ctx.workspaceId), eq(t.workspaceScimUsers.userId, u.id)) }) : null;
  if (existing) throw new ScimError(409, "이미 있는 사용자예요.", "uniqueness");
  if (!u) [u] = await db.insert(t.users).values({ email, name: nameOf(input) || email.split("@")[0]!.slice(0, 30), emailVerifiedAt: new Date() }).returning();
  const active = input.active !== false;
  await db.insert(t.workspaceScimUsers).values({ workspaceId: ctx.workspaceId, userId: u!.id, externalId: input.externalId?.slice(0, 200) ?? null, active });
  await applyActive(ctx, u!.id, active);
  await audit(ctx.workspaceId, null, "scim.user_created", { target: u!.id, meta: { email } });
  return toScim(await one(ctx, u!.id));
}

async function update(ctx: ScimCtx, id: string, ch: { active?: boolean; name?: string; externalId?: string | null }) {
  const r = await one(ctx, id);
  if (ch.name && ch.name !== r.name) await db.update(t.users).set({ name: ch.name }).where(eq(t.users.id, id));
  if (ch.active !== undefined && ch.active !== r.active) await applyActive(ctx, id, ch.active);
  await db.update(t.workspaceScimUsers).set({ ...(ch.active !== undefined ? { active: ch.active } : {}), ...(ch.externalId !== undefined ? { externalId: ch.externalId } : {}), updatedAt: new Date() }).where(eq(t.workspaceScimUsers.id, r.scimId));
  return toScim(await one(ctx, id));
}

/** PUT: 통째로 바꾸기 (이메일은 바꾸지 않는다) */
export const replaceUser = (ctx: ScimCtx, id: string, input: ScimUserIn) =>
  update(ctx, id, { active: input.active ?? true, name: nameOf(input) || undefined, externalId: input.externalId ?? null });

/** PATCH: Okta 는 {op:"replace", value:{active:false}}, Entra 는 {op:"Replace", path:"active", value:"False"} */
export async function patchUser(ctx: ScimCtx, id: string, body: { schemas?: string[]; Operations?: { op: string; path?: string; value?: unknown }[] }) {
  if (!body.schemas?.includes(PATCH_OP) || !Array.isArray(body.Operations)) throw new ScimError(400, "PatchOp 형식이 아니에요.", "invalidSyntax");
  const ch: { active?: boolean; name?: string; externalId?: string | null } = {};
  const bool = (v: unknown) => typeof v === "string" ? v.toLowerCase() === "true" : !!v;
  const r = await one(ctx, id);
  const parts = r.name.split(" ");
  let given = parts[0] ?? "", family = parts.slice(1).join(" ");
  for (const op of body.Operations) {
    const kind = op.op?.toLowerCase();
    if (kind !== "replace" && kind !== "add") continue; // remove 는 무시 (지울 수 있는 속성이 없다)
    const set = op.path ? { [op.path]: op.value } : (op.value as Record<string, unknown> ?? {});
    for (const [k, v] of Object.entries(set)) {
      const key = k.toLowerCase();
      if (key === "active") ch.active = bool(v);
      else if (key === "displayname" || key === "name.formatted") ch.name = String(v).slice(0, 30);
      else if (key === "name.givenname") given = String(v);
      else if (key === "name.familyname") family = String(v);
      else if (key === "name" && v && typeof v === "object") { const n = v as { givenName?: string; familyName?: string; formatted?: string }; if (n.formatted) ch.name = n.formatted.slice(0, 30); else { given = n.givenName ?? given; family = n.familyName ?? family; } }
      else if (key === "externalid") ch.externalId = v == null ? null : String(v).slice(0, 200);
    }
  }
  if (!ch.name && `${given} ${family}`.trim() !== r.name) ch.name = `${given} ${family}`.trim().slice(0, 30) || undefined;
  return update(ctx, id, ch);
}

/** DELETE: 멤버에서 빼고 로그아웃. 계정 자체는 남긴다 (개인 서버 · 결제 기록이 있을 수 있어서) */
export async function deleteUser(ctx: ScimCtx, id: string) {
  const r = await one(ctx, id);
  await applyActive(ctx, id, false);
  await db.delete(t.workspaceScimUsers).where(eq(t.workspaceScimUsers.id, r.scimId));
  await audit(ctx.workspaceId, null, "scim.user_deleted", { target: id });
}

export const serviceProviderConfig = () => ({
  schemas: ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
  documentationUri: appUrl("/docs/workspaces"),
  patch: { supported: true }, bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
  filter: { supported: true, maxResults: 200 }, changePassword: { supported: false }, sort: { supported: false }, etag: { supported: false },
  authenticationSchemes: [{ type: "oauthbearertoken", name: "Bearer token", description: "워크스페이스 › 보안에서 만든 SCIM 토큰", primary: true }],
  meta: { resourceType: "ServiceProviderConfig", location: `${scimBase()}/ServiceProviderConfig` },
});

export const resourceTypes = () => ({
  schemas: [LIST], totalResults: 1, startIndex: 1, itemsPerPage: 1,
  Resources: [{ schemas: ["urn:ietf:params:scim:schemas:core:2.0:ResourceType"], id: "User", name: "User", endpoint: "/Users", schema: SCIM_USER, meta: { resourceType: "ResourceType", location: `${scimBase()}/ResourceTypes/User` } }],
});

export const schemasList = () => ({
  schemas: [LIST], totalResults: 1, startIndex: 1, itemsPerPage: 1,
  Resources: [{
    schemas: ["urn:ietf:params:scim:schemas:core:2.0:Schema"], id: SCIM_USER, name: "User",
    attributes: [
      { name: "userName", type: "string", multiValued: false, required: true, caseExact: false, mutability: "readWrite", returned: "default", uniqueness: "server" },
      { name: "displayName", type: "string", multiValued: false, required: false, mutability: "readWrite", returned: "default", uniqueness: "none" },
      { name: "active", type: "boolean", multiValued: false, required: false, mutability: "readWrite", returned: "default", uniqueness: "none" },
      { name: "externalId", type: "string", multiValued: false, required: false, caseExact: true, mutability: "readWrite", returned: "default", uniqueness: "none" },
    ],
    meta: { resourceType: "Schema", location: `${scimBase()}/Schemas/${SCIM_USER}` },
  }],
});

/** 멤버 목록에 'SCIM 으로 관리' 를 표시할 때 */
export async function scimFlags(workspaceId: string, userIds: string[]) {
  if (!userIds.length) return new Map<string, boolean>();
  const r = await db.select({ userId: t.workspaceScimUsers.userId, active: t.workspaceScimUsers.active }).from(t.workspaceScimUsers)
    .where(and(eq(t.workspaceScimUsers.workspaceId, workspaceId), inArray(t.workspaceScimUsers.userId, userIds)));
  return new Map(r.map((x) => [x.userId, x.active]));
}
