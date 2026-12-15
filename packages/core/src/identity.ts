// Audest Identity: 기업 고객의 서비스가 "Audest 로 로그인" 을 붙일 수 있는 OpenID Connect 제공자.
// Authorization Code + PKCE(S256). 액세스 · 리프레시 토큰은 무작위 값이고 DB 에는 해시만 둔다. ID 토큰만 RS256 으로 서명한 JWT.
// 앱 로그인(grant)은 Audest 로그인(session)에 묶인다: Audest 에서 로그아웃하면 앱 토큰도 끝난다. offline_access 를 받은 것만 남는다.
import { createHash, createPublicKey, createSign, createVerify, generateKeyPairSync, randomUUID } from "node:crypto";
import { db, t, eq, and, isNull, inArray, desc, gt, lt, sql } from "@aude/db";
import type { IdentityAccess } from "@aude/db/schema";
import { encrypt, decrypt, randomToken, safeEqual, sha256 } from "./security";
import { accountsUrl } from "./env";
import { assertPublicUrl } from "./netGuard";
import { requireEnterprise, audit, policyBlock, wsAccess } from "./workspaces";

export type AppRow = typeof t.identityApps.$inferSelect;
type UserRow = typeof t.users.$inferSelect;
type GrantRow = typeof t.identityGrants.$inferSelect;

export const ID_SCOPES = ["openid", "profile", "email", "roles", "offline_access"] as const;
export const SCOPE_KO: Record<string, string> = { openid: "Audest 계정 번호", profile: "이름과 프로필 사진", email: "이메일 주소", roles: "이 서비스에서의 역할", offline_access: "로그아웃한 뒤에도 계속 접근" };
const CODE_TTL = 60_000, ID_TTL = 3600;
const s256 = (v: string) => createHash("sha256").update(v).digest("base64url");

// ───────── 서명 키 ─────────
async function signingKey() {
  const latest = () => db.query.identityKeys.findFirst({ orderBy: desc(t.identityKeys.createdAt) });
  let k = await latest();
  if (!k) {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const kid = randomToken(8);
    await db.insert(t.identityKeys).values({ kid, privateKey: encrypt(privateKey.export({ type: "pkcs8", format: "pem" }) as string), publicJwk: { ...publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" } });
    k = await latest();
  }
  return k!;
}
export async function jwks() {
  await signingKey();
  return { keys: (await db.select({ k: t.identityKeys.publicJwk }).from(t.identityKeys)).map((x) => x.k) };
}
async function signJwt(claims: Record<string, unknown>, typ = "JWT") {
  const k = await signingKey();
  const body = [{ alg: "RS256", kid: k.kid, typ }, claims].map((x) => Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");
  return `${body}.${createSign("RSA-SHA256").update(body).sign(decrypt(k.privateKey)).toString("base64url")}`;
}
/** 우리가 만든 ID 토큰인지 (로그아웃 힌트용이라 만료는 보지 않는다) */
async function readIdToken(jwt: string): Promise<{ sub: string; aud: string; sid: string } | null> {
  try {
    const [h, b, s] = jwt.split(".") as [string, string, string];
    const { kid, alg } = JSON.parse(Buffer.from(h, "base64url").toString()) as { kid: string; alg: string };
    const k = await db.query.identityKeys.findFirst({ where: eq(t.identityKeys.kid, kid) });
    if (!k || alg !== "RS256") return null;
    const pub = createPublicKey({ key: k.publicJwk as never, format: "jwk" });
    if (!createVerify("RSA-SHA256").update(`${h}.${b}`).verify(pub, Buffer.from(s, "base64url"))) return null;
    const c = JSON.parse(Buffer.from(b, "base64url").toString()) as { iss: string; sub: string; aud: string; sid: string };
    return c.iss === accountsUrl() ? c : null;
  } catch { return null; }
}

export function discovery() {
  return {
    issuer: accountsUrl(),
    authorization_endpoint: accountsUrl("/oauth/authorize"), token_endpoint: accountsUrl("/api/oauth/token"), userinfo_endpoint: accountsUrl("/api/oauth/userinfo"),
    jwks_uri: accountsUrl("/.well-known/jwks.json"), introspection_endpoint: accountsUrl("/api/oauth/introspect"), revocation_endpoint: accountsUrl("/api/oauth/revoke"),
    end_session_endpoint: accountsUrl("/oauth/logout"),
    response_types_supported: ["code"], response_modes_supported: ["query"], grant_types_supported: ["authorization_code", "refresh_token"],
    subject_types_supported: ["public"], id_token_signing_alg_values_supported: ["RS256"], code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post", "none"], prompt_values_supported: ["none", "login", "consent"],
    scopes_supported: [...ID_SCOPES], claims_supported: ["sub", "iss", "aud", "exp", "iat", "auth_time", "nonce", "sid", "name", "picture", "locale", "email", "email_verified", "role"],
    backchannel_logout_supported: true, backchannel_logout_session_supported: true, authorization_response_iss_parameter_supported: true,
  };
}

async function event(appId: string, type: string, o: { userId?: string; detail?: string; ip?: string } = {}) {
  await db.insert(t.identityEvents).values({ appId, type, userId: o.userId ?? null, detail: o.detail ?? null, ip: o.ip ?? null }).catch(() => undefined);
}

// ───────── 누가 들어올 수 있나 ─────────
/** 이 사람의 앱 역할. 들어올 수 없으면 null */
async function roleIn(app: AppRow, userId: string): Promise<string | null> {
  const row = await db.query.identityAppUsers.findFirst({ where: and(eq(t.identityAppUsers.appId, app.id), eq(t.identityAppUsers.userId, userId)) });
  if (row?.blocked) return null;
  if (app.accessMode === "ANYONE") return row?.role ?? "user";
  const m = await db.query.workspaceMembers.findFirst({ where: and(eq(t.workspaceMembers.workspaceId, app.workspaceId), eq(t.workspaceMembers.userId, userId)) });
  if (!m) return null;
  return app.accessMode === "ASSIGNED" ? row?.role ?? null : row?.role ?? "user";
}
async function liveApp(clientId: string) {
  const app = clientId ? await db.query.identityApps.findFirst({ where: eq(t.identityApps.clientId, clientId) }) : null;
  if (!app?.enabled) return null;
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, app.workspaceId) });
  return ws?.plan === "ENTERPRISE" ? app : null;
}

// ───────── 인가 요청 ─────────
export type AuthQuery = Partial<Record<"client_id" | "redirect_uri" | "response_type" | "scope" | "state" | "nonce" | "code_challenge" | "code_challenge_method" | "prompt" | "max_age", string>>;
export type AuthRequest = { app: AppRow; redirectUri: string; scopes: string[]; state?: string; nonce?: string; challenge?: string; prompt: string[]; maxAge?: number };
/** redirect 가 있으면 앱으로 돌려보낼 오류, 없으면 우리 화면에 보여 줄 오류 (주소를 믿을 수 없을 때) */
export class OAuthError extends Error { constructor(public code: string, message: string, public redirect?: string, public status = 400) { super(message); } }

const withParams = (uri: string, p: Record<string, string | undefined>) => { const u = new URL(uri); for (const [k, v] of Object.entries(p)) if (v !== undefined) u.searchParams.set(k, v); return u.toString(); };
/** 등록된 주소로 돌려보내는 오류 */
export const backWith = (r: { redirectUri: string; state?: string }, code: string, msg: string) => new OAuthError(code, msg, withParams(r.redirectUri, { error: code, error_description: msg, state: r.state, iss: accountsUrl() }));

export async function readAuthorize(q: AuthQuery): Promise<AuthRequest> {
  const app = await liveApp(q.client_id ?? "");
  if (!app) throw new OAuthError("invalid_client", "등록되지 않았거나 꺼져 있는 서비스예요.");
  const redirectUri = q.redirect_uri ?? "";
  if (!app.redirectUris.includes(redirectUri)) throw new OAuthError("invalid_request", "돌아갈 주소가 이 서비스에 등록되어 있지 않아요.");
  const r = { redirectUri, state: q.state };
  if (q.response_type !== "code") throw backWith(r, "unsupported_response_type", "response_type must be code");
  const scopes = [...new Set((q.scope ?? "").split(/\s+/).filter(Boolean))];
  if (!scopes.includes("openid")) throw backWith(r, "invalid_scope", "openid scope is required");
  if (scopes.some((s) => !app.scopes.includes(s))) throw backWith(r, "invalid_scope", "scope is not allowed for this client");
  if (q.code_challenge ? q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge) : !app.secretHash) throw backWith(r, "invalid_request", "PKCE with S256 is required");
  const maxAge = q.max_age !== undefined && /^\d+$/.test(q.max_age) ? Number(q.max_age) : undefined;
  return { app, redirectUri, scopes, state: q.state, nonce: q.nonce?.slice(0, 500), challenge: q.code_challenge, prompt: (q.prompt ?? "").split(/\s+/).filter(Boolean), maxAge };
}

/** 들어올 수 없으면 이유(한국어) */
export async function denyReason(r: AuthRequest, user: UserRow, ip: string): Promise<string | null> {
  if ((await roleIn(r.app, user.id)) === null) { await event(r.app.id, "denied", { userId: user.id, detail: "access", ip }); return "이 서비스를 쓸 권한이 없어요. 서비스 관리자에게 문의해 주세요."; }
  if (r.app.accessMode !== "ANYONE") {
    const why = await policyBlock(r.app.workspaceId, user, ip);
    if (why) { await event(r.app.id, "denied", { userId: user.id, detail: "policy", ip }); return why; }
  }
  return null;
}

export async function needsConsent(r: AuthRequest, userId: string) {
  if (r.prompt.includes("consent")) return true;
  const c = await db.query.identityConsents.findFirst({ where: and(eq(t.identityConsents.appId, r.app.id), eq(t.identityConsents.userId, userId)) });
  return !c || r.scopes.some((s) => !c.scopes.includes(s));
}

export async function approve(r: AuthRequest, user: UserRow, session: { id: string; createdAt: Date }, ip: string): Promise<string> {
  const had = await db.query.identityConsents.findFirst({ where: and(eq(t.identityConsents.appId, r.app.id), eq(t.identityConsents.userId, user.id)) });
  const scopes = [...new Set([...(had?.scopes ?? []), ...r.scopes])];
  await db.insert(t.identityConsents).values({ appId: r.app.id, userId: user.id, scopes })
    .onConflictDoUpdate({ target: [t.identityConsents.appId, t.identityConsents.userId], set: { scopes } });
  const [g] = await db.insert(t.identityGrants).values({ appId: r.app.id, userId: user.id, sessionId: session.id, scopes: r.scopes, authTime: session.createdAt }).returning();
  const code = randomToken(32);
  await db.insert(t.identityTokens).values({ tokenHash: sha256(code), grantId: g!.id, kind: "code", redirectUri: r.redirectUri, nonce: r.nonce ?? null, codeChallenge: r.challenge ?? null, expiresAt: new Date(Date.now() + CODE_TTL) });
  await event(r.app.id, "login", { userId: user.id, ip });
  return withParams(r.redirectUri, { code, state: r.state, iss: accountsUrl() });
}

// ───────── 토큰 ─────────
export async function clientOf(id: string, secret: string | null): Promise<AppRow> {
  const app = await liveApp(id);
  if (!app || (app.secretHash ? !secret || !safeEqual(sha256(secret), app.secretHash) : !!secret)) throw new OAuthError("invalid_client", "client authentication failed", undefined, 401);
  return app;
}
/** 앱 로그인이 아직 살아 있는지: 취소 · 로그아웃 · 정지 · 권한 빼기를 모두 본다 */
async function liveGrant(g: GrantRow | undefined, app: AppRow) {
  if (!g || g.revokedAt || g.appId !== app.id) return null;
  if (!g.scopes.includes("offline_access")) {
    const s = await db.query.sessions.findFirst({ where: and(eq(t.sessions.id, g.sessionId), gt(t.sessions.expiresAt, new Date())), columns: { id: true } });
    if (!s) return null;
  }
  const user = await db.query.users.findFirst({ where: eq(t.users.id, g.userId) });
  if (!user || user.banned || user.deletedAt) return null;
  const role = await roleIn(app, user.id);
  return role === null ? null : { g, user, role };
}
function claims(user: UserRow, role: string, scopes: string[]) {
  return {
    sub: user.id,
    ...(scopes.includes("profile") ? { name: user.name, locale: user.locale, ...(user.avatar?.startsWith("https://") ? { picture: user.avatar } : {}) } : {}),
    ...(scopes.includes("email") ? { email: user.email, email_verified: !!user.emailVerifiedAt } : {}),
    ...(scopes.includes("roles") ? { role } : {}),
  };
}
const revoke = (grantId: string) => db.update(t.identityGrants).set({ revokedAt: new Date() }).where(and(eq(t.identityGrants.id, grantId), isNull(t.identityGrants.revokedAt)));

async function issue(app: AppRow, live: NonNullable<Awaited<ReturnType<typeof liveGrant>>>, nonce: string | null) {
  const { g, user, role } = live;
  const access = randomToken(32), refresh = randomToken(40), now = Math.floor(Date.now() / 1000);
  await db.insert(t.identityTokens).values([
    { tokenHash: sha256(access), grantId: g.id, kind: "access", expiresAt: new Date(Date.now() + app.accessTtl * 1000) },
    { tokenHash: sha256(refresh), grantId: g.id, kind: "refresh", expiresAt: new Date(Date.now() + app.refreshTtl * 1000) },
  ]);
  await db.update(t.identityGrants).set({ lastUsedAt: new Date() }).where(eq(t.identityGrants.id, g.id));
  const id_token = await signJwt({
    iss: accountsUrl(), aud: app.clientId, iat: now, exp: now + ID_TTL, auth_time: Math.floor(g.authTime.getTime() / 1000), sid: g.id, ...(nonce ? { nonce } : {}),
    at_hash: createHash("sha256").update(access).digest().subarray(0, 16).toString("base64url"), ...claims(user, role, g.scopes),
  });
  return { access_token: access, token_type: "Bearer", expires_in: app.accessTtl, refresh_token: refresh, id_token, scope: g.scopes.join(" ") };
}
const bad = () => new OAuthError("invalid_grant", "code or token is invalid, expired or already used");

/** 한 번만 쓰이게 표시하며 꺼낸다. 이미 쓴 것이 또 오면 훔친 것으로 보고 앱 로그인을 통째로 끊는다 */
async function take(app: AppRow, token: string, kind: "code" | "refresh") {
  const hash = sha256(token);
  const row = await db.query.identityTokens.findFirst({ where: and(eq(t.identityTokens.tokenHash, hash), eq(t.identityTokens.kind, kind)) });
  const g = row && await db.query.identityGrants.findFirst({ where: eq(t.identityGrants.id, row.grantId) });
  if (!row || g?.appId !== app.id) throw bad();
  const [first] = await db.update(t.identityTokens).set({ usedAt: new Date() }).where(and(eq(t.identityTokens.tokenHash, hash), isNull(t.identityTokens.usedAt))).returning();
  if (!first) { await revoke(g.id); await event(app.id, "denied", { userId: g.userId, detail: `${kind}-reuse` }); throw bad(); }
  if (row.expiresAt < new Date()) throw bad();
  return { row, g };
}
export async function exchangeCode(app: AppRow, code: string, redirectUri: string, verifier: string | null) {
  const { row, g } = await take(app, code, "code");
  if (row.redirectUri !== redirectUri) throw bad();
  if (row.codeChallenge ? !verifier || !safeEqual(s256(verifier), row.codeChallenge) : !!verifier) throw bad();
  const live = await liveGrant(g, app);
  if (!live) throw bad();
  await event(app.id, "token", { userId: g.userId });
  return issue(app, live, row.nonce);
}
export async function refreshTokens(app: AppRow, token: string) {
  const { g } = await take(app, token, "refresh");
  const live = await liveGrant(g, app);
  if (!live) throw bad();
  await event(app.id, "refresh", { userId: g.userId });
  return issue(app, live, null);
}
async function findLive(token: string, kinds: string[]) {
  const row = await db.query.identityTokens.findFirst({ where: and(eq(t.identityTokens.tokenHash, sha256(token)), inArray(t.identityTokens.kind, kinds), isNull(t.identityTokens.usedAt), gt(t.identityTokens.expiresAt, new Date())) });
  const g = row && await db.query.identityGrants.findFirst({ where: eq(t.identityGrants.id, row.grantId) });
  const a = g && await db.query.identityApps.findFirst({ where: eq(t.identityApps.id, g.appId) });
  const app = a ? await liveApp(a.clientId) : null;
  const live = app ? await liveGrant(g, app) : null;
  return row && live && app ? { row, app, ...live } : null;
}
export async function userinfo(token: string) {
  const x = await findLive(token, ["access"]);
  if (!x) throw new OAuthError("invalid_token", "token is invalid or expired", undefined, 401);
  return claims(x.user, x.role, x.g.scopes);
}
export async function introspect(app: AppRow, token: string) {
  const x = await findLive(token, ["access", "refresh"]);
  if (!x || x.app.id !== app.id) return { active: false };
  return { active: true, client_id: app.clientId, sub: x.user.id, scope: x.g.scopes.join(" "), token_type: x.row.kind === "access" ? "Bearer" : "refresh_token", exp: Math.floor(x.row.expiresAt.getTime() / 1000), iat: Math.floor(x.row.createdAt.getTime() / 1000), iss: accountsUrl() };
}
/** 토큰 하나를 취소하면 그 앱 로그인 전체를 끝낸다 */
export async function revokeToken(app: AppRow, token: string) {
  const row = await db.query.identityTokens.findFirst({ where: eq(t.identityTokens.tokenHash, sha256(token)) });
  const g = row && await db.query.identityGrants.findFirst({ where: eq(t.identityGrants.id, row.grantId) });
  if (g && g.appId === app.id) await revoke(g.id);
}

// ───────── 로그아웃 ─────────
/** Audest 로그인이 끝날 때: 이어진 앱 로그인을 끝내고, 앱이 원하면 서버끼리 알린다 (Back-Channel Logout) */
export async function endSession(sessionIds: string[]) {
  if (!sessionIds.length) return;
  const gs = await db.update(t.identityGrants).set({ revokedAt: new Date() })
    .where(and(inArray(t.identityGrants.sessionId, sessionIds), isNull(t.identityGrants.revokedAt), sql`not ('offline_access' = any(${t.identityGrants.scopes}))`)).returning();
  for (const g of gs) {
    const app = await db.query.identityApps.findFirst({ where: eq(t.identityApps.id, g.appId) });
    if (!app) continue;
    await event(app.id, "logout", { userId: g.userId });
    if (!app.backchannelUri) continue;
    const now = Math.floor(Date.now() / 1000);
    const jwt = await signJwt({ iss: accountsUrl(), aud: app.clientId, sub: g.userId, sid: g.id, iat: now, exp: now + 120, jti: randomUUID(), events: { "http://schemas.openid.net/event/backchannel-logout": {} } }, "logout+jwt");
    void assertPublicUrl(app.backchannelUri).then((u) => fetch(u, { method: "POST", redirect: "manual", body: new URLSearchParams({ logout_token: jwt }), signal: AbortSignal.timeout(5000) })).catch(() => undefined);
  }
}
/** 앱이 보낸 로그아웃 요청. 우리가 준 ID 토큰이 있어야 묻지 않고 로그아웃하고, 돌아갈 주소는 등록된 것만 */
export async function readLogout(q: { id_token_hint?: string; client_id?: string; post_logout_redirect_uri?: string; state?: string }, userId: string | null) {
  const hint = q.id_token_hint ? await readIdToken(q.id_token_hint) : null;
  const app = await liveApp(hint?.aud ?? q.client_id ?? "");
  const to = app && q.post_logout_redirect_uri && app.logoutUris.includes(q.post_logout_redirect_uri) ? withParams(q.post_logout_redirect_uri, { state: q.state }) : null;
  return { appName: app?.name ?? null, to, trusted: !!hint && (!userId || hint.sub === userId) };
}

// ───────── 사용자: 연결된 서비스 ─────────
export async function connectedApps(userId: string) {
  return db.select({ id: t.identityApps.id, name: t.identityApps.name, logoUrl: t.identityApps.logoUrl, company: t.workspaces.name, scopes: t.identityConsents.scopes, since: t.identityConsents.createdAt })
    .from(t.identityConsents).innerJoin(t.identityApps, eq(t.identityApps.id, t.identityConsents.appId)).innerJoin(t.workspaces, eq(t.workspaces.id, t.identityApps.workspaceId))
    .where(eq(t.identityConsents.userId, userId)).orderBy(desc(t.identityConsents.createdAt));
}
export async function disconnectApp(userId: string, appId: string) {
  await db.update(t.identityGrants).set({ revokedAt: new Date() }).where(and(eq(t.identityGrants.userId, userId), eq(t.identityGrants.appId, appId), isNull(t.identityGrants.revokedAt)));
  await db.delete(t.identityConsents).where(and(eq(t.identityConsents.userId, userId), eq(t.identityConsents.appId, appId)));
}

// ───────── 관리 (기업 워크스페이스의 관리자) ─────────
type Actor = { id: string; role?: string };
export type AppInput = Partial<{ name: string; logoUrl: string | null; brandColor: string | null; redirectUris: string[]; logoutUris: string[]; backchannelUri: string | null; scopes: string[]; accessMode: IdentityAccess; accessTtl: number; refreshTtl: number; sandbox: boolean; enabled: boolean }>;

function checkUris(list: string[], sandbox: boolean) {
  const out = [...new Set(list.map((x) => x.trim()).filter(Boolean))];
  if (out.length > 20) throw new Error("주소는 20개까지 넣을 수 있어요.");
  for (const x of out) {
    let u: URL; try { u = new URL(x); } catch { throw new Error(`주소 형식이 맞지 않아요: ${x}`); }
    const local = u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname);
    if (u.hash || u.username || u.password) throw new Error(`주소에 # 이나 아이디를 넣을 수 없어요: ${x}`);
    if (u.protocol !== "https:" && !(sandbox && local)) throw new Error(local ? "http://localhost 주소는 시험 모드에서만 쓸 수 있어요." : `https 주소만 넣을 수 있어요: ${x}`);
  }
  return out;
}
async function clean(p: AppInput, cur?: AppRow) {
  const sandbox = p.sandbox ?? cur?.sandbox ?? true;
  const set: Partial<typeof t.identityApps.$inferInsert> = {};
  if (p.name !== undefined) { if (p.name.trim().length < 2) throw new Error("서비스 이름은 2자 이상이어야 해요."); set.name = p.name.trim().slice(0, 60); }
  if (p.redirectUris || p.sandbox !== undefined) set.redirectUris = checkUris(p.redirectUris ?? cur?.redirectUris ?? [], sandbox);
  if (p.logoutUris || p.sandbox !== undefined) set.logoutUris = checkUris(p.logoutUris ?? cur?.logoutUris ?? [], sandbox);
  if (p.backchannelUri !== undefined) set.backchannelUri = p.backchannelUri?.trim() ? (await assertPublicUrl(p.backchannelUri.trim())).toString() : null;
  if (p.logoUrl !== undefined) set.logoUrl = p.logoUrl?.trim() ? checkUris([p.logoUrl], false)[0]! : null;
  if (p.brandColor !== undefined) { if (p.brandColor && !/^#[0-9a-f]{6}$/i.test(p.brandColor)) throw new Error("색은 #8b6cff 처럼 적어 주세요."); set.brandColor = p.brandColor || null; }
  if (p.scopes) set.scopes = ID_SCOPES.filter((s) => s === "openid" || p.scopes!.includes(s));
  if (p.accessMode) set.accessMode = p.accessMode;
  if (p.accessTtl !== undefined) set.accessTtl = Math.min(86400, Math.max(300, Math.round(p.accessTtl)));
  if (p.refreshTtl !== undefined) set.refreshTtl = Math.min(90 * 86400, Math.max(3600, Math.round(p.refreshTtl)));
  if (p.sandbox !== undefined) set.sandbox = p.sandbox;
  if (p.enabled !== undefined) set.enabled = p.enabled;
  return set;
}
async function appFor(appId: string, actor: Actor) {
  const app = await db.query.identityApps.findFirst({ where: eq(t.identityApps.id, appId) });
  if (!app) throw new Error("서비스를 찾을 수 없어요.");
  await wsAccess(app.workspaceId, actor, "ADMIN");
  return app;
}
const view = ({ secretHash, ...a }: AppRow) => ({ ...a, confidential: !!secretHash });

export async function listApps(workspaceId: string, actor: Actor) {
  await wsAccess(workspaceId, actor, "ADMIN");
  return (await db.select().from(t.identityApps).where(eq(t.identityApps.workspaceId, workspaceId)).orderBy(desc(t.identityApps.createdAt))).map(view);
}
export async function createApp(workspaceId: string, actor: Actor, p: { name: string; redirectUris: string[]; confidential: boolean }) {
  await wsAccess(workspaceId, actor, "ADMIN");
  await requireEnterprise(workspaceId);
  if ((await listApps(workspaceId, actor)).length >= 50) throw new Error("서비스는 50개까지 만들 수 있어요.");
  const set = await clean({ name: p.name, redirectUris: p.redirectUris, sandbox: true });
  const secret = p.confidential ? `ads_${randomToken(32)}` : null;
  const [app] = await db.insert(t.identityApps).values({ ...set, name: set.name!, workspaceId, clientId: `aud_${randomToken(12)}`, secretHash: secret ? sha256(secret) : null }).returning();
  await audit(workspaceId, actor.id, "app.created", { target: app!.id, meta: { name: app!.name } });
  return { ...view(app!), secret };
}
export async function updateApp(appId: string, actor: Actor, p: AppInput) {
  const app = await appFor(appId, actor);
  await requireEnterprise(app.workspaceId);
  const set = await clean(p, app);
  if (Object.keys(set).length) await db.update(t.identityApps).set(set).where(eq(t.identityApps.id, appId));
  await audit(app.workspaceId, actor.id, "app.updated", { target: appId, meta: { name: app.name, changed: Object.keys(set) } });
}
export async function rotateSecret(appId: string, actor: Actor) {
  const app = await appFor(appId, actor);
  if (!app.secretHash) throw new Error("공개 앱은 비밀 키를 쓰지 않아요.");
  const secret = `ads_${randomToken(32)}`;
  await db.update(t.identityApps).set({ secretHash: sha256(secret) }).where(eq(t.identityApps.id, appId));
  await audit(app.workspaceId, actor.id, "app.secret", { target: appId, meta: { name: app.name } });
  return { secret };
}
export async function deleteApp(appId: string, actor: Actor) {
  const app = await appFor(appId, actor);
  await db.delete(t.identityApps).where(eq(t.identityApps.id, appId));
  await audit(app.workspaceId, actor.id, "app.deleted", { target: appId, meta: { name: app.name } });
}
export async function setAppUser(appId: string, actor: Actor, p: { email: string; role: string; blocked?: boolean; remove?: boolean }) {
  const app = await appFor(appId, actor);
  const [u] = await db.select({ id: t.users.id, name: t.users.name }).from(t.users)
    .innerJoin(t.workspaceMembers, and(eq(t.workspaceMembers.userId, t.users.id), eq(t.workspaceMembers.workspaceId, app.workspaceId)))
    .where(eq(t.users.email, p.email.trim().toLowerCase())).limit(1);
  if (!u) throw new Error("이 워크스페이스 멤버의 이메일만 넣을 수 있어요.");
  const role = p.role.trim() || "user";
  if (p.remove) await db.delete(t.identityAppUsers).where(and(eq(t.identityAppUsers.appId, appId), eq(t.identityAppUsers.userId, u.id)));
  else {
    if (!/^[A-Za-z0-9_.:-]{1,40}$/.test(role)) throw new Error("역할 이름은 영문 · 숫자 · _ . : - 로 적어 주세요.");
    await db.insert(t.identityAppUsers).values({ appId, userId: u.id, role, blocked: !!p.blocked }).onConflictDoUpdate({ target: [t.identityAppUsers.appId, t.identityAppUsers.userId], set: { role, blocked: !!p.blocked } });
  }
  await audit(app.workspaceId, actor.id, "app.user", { target: u.id, meta: { name: app.name, user: u.name, role: p.remove ? null : role, blocked: !!p.blocked } });
}
export async function appDetail(appId: string, actor: Actor) {
  const app = await appFor(appId, actor);
  const since = new Date(Date.now() - 14 * 86400_000);
  const [users, events, recent] = await Promise.all([
    db.select({ name: t.users.name, email: t.users.email, role: t.identityAppUsers.role, blocked: t.identityAppUsers.blocked }).from(t.identityAppUsers).innerJoin(t.users, eq(t.users.id, t.identityAppUsers.userId)).where(eq(t.identityAppUsers.appId, appId)),
    db.select({ id: t.identityEvents.id, type: t.identityEvents.type, detail: t.identityEvents.detail, ip: t.identityEvents.ip, createdAt: t.identityEvents.createdAt, user: t.users.name })
      .from(t.identityEvents).leftJoin(t.users, eq(t.users.id, t.identityEvents.userId)).where(eq(t.identityEvents.appId, appId)).orderBy(desc(t.identityEvents.createdAt)).limit(50),
    db.select({ type: t.identityEvents.type, n: sql<number>`count(*)::int`, people: sql<number>`count(distinct ${t.identityEvents.userId})::int` })
      .from(t.identityEvents).where(and(eq(t.identityEvents.appId, appId), gt(t.identityEvents.createdAt, since))).groupBy(t.identityEvents.type),
  ]);
  return { app: view(app), issuer: accountsUrl(), users, events, recent };
}
/** 워커가 하루에 한 번: 끝난 토큰과 오래된 기록 지우기 */
export async function cleanIdentity() {
  await db.delete(t.identityTokens).where(lt(t.identityTokens.expiresAt, new Date(Date.now() - 86400_000)));
  await db.delete(t.identityEvents).where(lt(t.identityEvents.createdAt, new Date(Date.now() - 180 * 86400_000)));
  await db.delete(t.qrLogins).where(lt(t.qrLogins.expiresAt, new Date(Date.now() - 86400_000)));
  await db.delete(t.emailChanges).where(lt(t.emailChanges.expiresAt, new Date()));
}
