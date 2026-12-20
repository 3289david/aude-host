// 기업 로그인
// 1) 회사 SSO: OpenID Connect 또는 SAML 2.0 (Google Workspace · Microsoft Entra ID · Okta · Keycloak · ADFS 등).
//    회사 이메일 도메인을 DNS TXT 로 확인한 워크스페이스만. 처음 로그인하는 직원은 계정을 만들고 멤버로 넣는다 (JIT).
//    회사 그룹 → 역할 매핑이 있으면 로그인할 때마다 역할을 맞춘다.
// 2) 인증서 로그인: Audest 가 만든 클라이언트 인증서(.p12)를 브라우저에 설치하고, 인증서 전용 주소로 들어오면 지문으로 로그인.
import { resolveTxt } from "node:dns/promises";
import { createHash, randomBytes, X509Certificate } from "node:crypto";
import forge from "node-forge";
import { SAML, ValidateInResponseTo, type CacheProvider, type Profile } from "@node-saml/node-saml";
import { db, t, eq, and } from "@aude/db";
import type { WorkspaceRole } from "@aude/db/schema";
import { encrypt, decrypt, randomToken } from "./security";
import { assertPublicUrl } from "./netGuard";
import { wsAccess, audit, requireEnterprise, isEnterprise, inEnterprise, WS_ROLES } from "./workspaces";
import { accountsUrl } from "./env";

// ───────────── SSO 설정 ─────────────
const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const PUBLIC_MAIL = new Set(["gmail.com", "naver.com", "daum.net", "hanmail.net", "kakao.com", "outlook.com", "hotmail.com", "icloud.com", "yahoo.com", "nate.com"]);
/** SSO 로 줄 수 있는 역할 (소유자는 안 된다) */
const SSO_ROLES: WorkspaceRole[] = WS_ROLES.filter((r) => r !== "OWNER");

export const samlSp = () => ({
  entityId: accountsUrl("/api/auth/sso/saml/metadata"),
  acsUrl: accountsUrl("/api/auth/sso/saml"),
  metadataUrl: accountsUrl("/api/auth/sso/saml/metadata"),
});

export async function ssoSettings(workspaceId: string, user: { id: string }) {
  await wsAccess(workspaceId, user, "ADMIN");
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  return {
    callbackUrl: accountsUrl("/api/auth/sso/callback"),
    saml: samlSp(),
    sso: s ? {
      protocol: s.protocol, issuer: s.issuer, clientId: s.clientId ?? "", entryPoint: s.samlEntryPoint ?? "", certInfo: s.samlCert ? certInfo(s.samlCert) : null,
      emailDomain: s.emailDomain, enabled: s.enabled, verified: !!s.domainVerifiedAt, txtName: `_audest.${s.emailDomain}`, txtValue: `audest-verify=${s.verifyToken}`,
      defaultRole: s.defaultRole, groupRoles: s.groupRoles, autoJoin: s.autoJoin,
    } : null,
  };
}

/** PEM 이든 base64 본문이든 받아서 base64 본문만 남긴다. 인증서가 아니면 오류 */
function cleanCert(raw: string): string {
  const body = raw.replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
  try { new X509Certificate(`-----BEGIN CERTIFICATE-----\n${body.match(/.{1,64}/g)?.join("\n")}\n-----END CERTIFICATE-----`); } catch { throw new Error("IdP 인증서 형식이 맞지 않아요. PEM(BEGIN CERTIFICATE) 본문을 붙여 넣어 주세요."); }
  return body;
}
const pem = (body: string) => `-----BEGIN CERTIFICATE-----\n${body.match(/.{1,64}/g)?.join("\n")}\n-----END CERTIFICATE-----`;
function certInfo(body: string) {
  try { const c = new X509Certificate(pem(body)); return { subject: c.subject.split("\n").find((x) => x.startsWith("CN="))?.slice(3) ?? c.subject, validTo: new Date(c.validTo).toISOString() }; }
  catch { return null; }
}

/** IdP 메타데이터(XML 또는 주소)에서 Entity ID · 로그인 주소 · 서명 인증서를 읽는다 */
async function readIdpMetadata(raw: string) {
  let xml = raw.trim();
  if (/^https:\/\//i.test(xml)) {
    const u = await assertPublicUrl(xml);
    const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!r?.ok) throw new Error("메타데이터 주소를 열지 못했어요.");
    xml = (await r.text()).slice(0, 500_000);
  }
  const entityId = xml.match(/<(?:\w+:)?EntityDescriptor\b[^>]*\bentityID="([^"]+)"/)?.[1];
  const sso = [...xml.matchAll(/<(?:\w+:)?SingleSignOnService\b[^>]*>/g)].map((m) => m[0]);
  const redirect = sso.find((x) => x.includes("HTTP-Redirect")) ?? sso[0];
  const entryPoint = redirect?.match(/\bLocation="([^"]+)"/)?.[1];
  const idp = xml.match(/<(?:\w+:)?IDPSSODescriptor[\s\S]*?<\/(?:\w+:)?IDPSSODescriptor>/)?.[0] ?? xml;
  const signing = idp.match(/<(?:\w+:)?KeyDescriptor(?![^>]*use="encryption")[^>]*>[\s\S]*?<(?:\w+:)?X509Certificate>([\s\S]*?)<\/(?:\w+:)?X509Certificate>/)?.[1];
  if (!entityId || !entryPoint || !signing) throw new Error("메타데이터에서 Entity ID · 로그인 주소 · 서명 인증서를 찾지 못했어요.");
  return { entityId: entityId.replace(/&amp;/g, "&"), entryPoint: entryPoint.replace(/&amp;/g, "&"), cert: signing };
}

type SaveInput = {
  protocol?: "oidc" | "saml"; emailDomain: string;
  issuer?: string; clientId?: string; clientSecret?: string;
  metadata?: string; entryPoint?: string; cert?: string;
};

export async function saveSso(workspaceId: string, user: { id: string }, input: SaveInput) {
  await wsAccess(workspaceId, user, "ADMIN");
  await requireEnterprise(workspaceId);
  const protocol = input.protocol ?? "oidc";
  const domain = input.emailDomain.trim().toLowerCase().replace(/^@/, "");
  if (!DOMAIN_RE.test(domain)) throw new Error("회사 이메일 도메인을 확인해 주세요. (예: company.co.kr)");
  if (PUBLIC_MAIL.has(domain)) throw new Error("누구나 쓰는 메일 도메인은 SSO 에 쓸 수 없어요. 회사 도메인을 적어 주세요.");
  const cur = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  const taken = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.emailDomain, domain) });
  if (taken && taken.workspaceId !== workspaceId) throw new Error("이 도메인은 다른 워크스페이스가 이미 쓰고 있어요.");

  let fields: Partial<typeof t.workspaceSso.$inferInsert>;
  if (protocol === "oidc") {
    const issuer = (input.issuer ?? "").trim().replace(/\/$/, "");
    if (!issuer || !input.clientId?.trim()) throw new Error("Issuer 주소와 Client ID 를 적어 주세요.");
    await assertPublicUrl(issuer);
    await discover(issuer); // 주소가 맞는지 먼저 확인
    const secret = input.clientSecret?.trim();
    if (!secret && !(cur?.protocol === "oidc" && cur.clientSecret)) throw new Error("Client Secret 을 적어 주세요.");
    fields = { protocol, issuer, clientId: input.clientId.trim(), ...(secret ? { clientSecret: encrypt(secret) } : {}), samlEntryPoint: null, samlCert: null };
  } else {
    let entityId = input.issuer?.trim() ?? "", entryPoint = input.entryPoint?.trim() ?? "", cert = input.cert?.trim() ?? "";
    if (input.metadata?.trim()) ({ entityId, entryPoint, cert } = await readIdpMetadata(input.metadata));
    if (!cert && cur?.protocol === "saml" && cur.samlCert) cert = cur.samlCert;
    if (!entityId || !entryPoint || !cert) throw new Error("메타데이터를 넣거나, IdP Entity ID · 로그인 주소 · 인증서를 모두 적어 주세요.");
    if (!/^https:\/\//i.test(entryPoint)) throw new Error("IdP 로그인 주소는 https 로 시작해야 해요.");
    await assertPublicUrl(entryPoint);
    fields = { protocol, issuer: entityId.slice(0, 500), samlEntryPoint: entryPoint, samlCert: cleanCert(cert), clientId: null, clientSecret: null };
  }
  const domainChanged = cur && cur.emailDomain !== domain;
  const values = { ...fields, emailDomain: domain, ...(domainChanged || !cur ? { verifyToken: randomToken(12).replace(/[^A-Za-z0-9]/g, ""), domainVerifiedAt: null, enabled: false } : {}) };
  if (cur) await db.update(t.workspaceSso).set(values).where(eq(t.workspaceSso.workspaceId, workspaceId));
  else await db.insert(t.workspaceSso).values({ workspaceId, issuer: fields.issuer!, verifyToken: values.verifyToken!, ...values });
  await audit(workspaceId, user.id, "sso.updated", { meta: { protocol, issuer: fields.issuer, emailDomain: domain } });
}

/** 처음 들어온 직원의 역할과, 회사 그룹 → 역할 매핑 */
export async function saveSsoRoles(workspaceId: string, user: { id: string }, input: { defaultRole: WorkspaceRole; groupRoles: Record<string, WorkspaceRole> }) {
  await wsAccess(workspaceId, user, "ADMIN");
  await requireEnterprise(workspaceId);
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  if (!s) throw new Error("SSO 를 먼저 저장해 주세요.");
  if (!SSO_ROLES.includes(input.defaultRole)) throw new Error("기본 역할을 확인해 주세요.");
  const entries = Object.entries(input.groupRoles).map(([g, r]) => [g.trim().slice(0, 200), r] as const).filter(([g]) => g);
  if (entries.length > 50) throw new Error("그룹은 50개까지 넣을 수 있어요.");
  if (entries.some(([, r]) => !SSO_ROLES.includes(r))) throw new Error("그룹에 줄 역할을 확인해 주세요.");
  const groupRoles = Object.fromEntries(entries);
  await db.update(t.workspaceSso).set({ defaultRole: input.defaultRole, groupRoles }).where(eq(t.workspaceSso.workspaceId, workspaceId));
  await audit(workspaceId, user.id, "sso.roles_updated", { meta: { defaultRole: input.defaultRole, groups: entries.length } });
}

/** _audest.<도메인> TXT 에 audest-verify=<토큰> 이 있으면 확인 완료 */
export async function verifySsoDomain(workspaceId: string, user: { id: string }) {
  await wsAccess(workspaceId, user, "ADMIN");
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  if (!s) throw new Error("SSO 를 먼저 저장해 주세요.");
  const recs = (await resolveTxt(`_audest.${s.emailDomain}`).catch(() => [] as string[][])).map((r) => r.join(""));
  if (!recs.includes(`audest-verify=${s.verifyToken}`)) throw new Error("TXT 레코드를 아직 찾지 못했어요. DNS 는 반영까지 몇 분 걸릴 수 있어요.");
  await db.update(t.workspaceSso).set({ domainVerifiedAt: new Date() }).where(eq(t.workspaceSso.workspaceId, workspaceId));
  await audit(workspaceId, user.id, "sso.verified", { meta: { domain: s.emailDomain } });
}

export async function enableSso(workspaceId: string, user: { id: string }, on: boolean) {
  await wsAccess(workspaceId, user, "ADMIN");
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  if (!s) throw new Error("SSO 를 먼저 저장해 주세요.");
  if (on) await requireEnterprise(workspaceId);
  if (on && !s.domainVerifiedAt) throw new Error("회사 도메인을 먼저 확인해 주세요.");
  await db.update(t.workspaceSso).set({ enabled: on }).where(eq(t.workspaceSso.workspaceId, workspaceId));
  if (!on) await db.update(t.workspaces).set({ ssoEnforced: false }).where(eq(t.workspaces.id, workspaceId));
  await audit(workspaceId, user.id, "sso.updated", { meta: { enabled: on } });
}

// ───────────── 공통: 로그인한 직원을 계정 · 멤버로 ─────────────
type SsoRow = typeof t.workspaceSso.$inferSelect;
const RANK: Record<WorkspaceRole, number> = { OWNER: 5, ADMIN: 4, MEMBER: 3, BILLING: 2, VIEWER: 1 };

/** 그룹 매핑으로 정해지는 역할 (여러 개면 가장 높은 것). 매핑에 걸리는 그룹이 없으면 null */
export function mappedRole(groupRoles: Record<string, WorkspaceRole>, groups: string[]): WorkspaceRole | null {
  let best: WorkspaceRole | null = null;
  const lower = new Map(Object.entries(groupRoles).map(([g, r]) => [g.toLowerCase(), r]));
  for (const g of groups) {
    const r = lower.get(g.toLowerCase());
    if (r && (!best || RANK[r] > RANK[best])) best = r;
  }
  return best;
}

async function joinBySso(s: SsoRow, p: { email: string; name?: string; groups: string[] }, method: "sso.login" | "saml.login", ip?: string): Promise<string> {
  const email = p.email.toLowerCase().trim();
  if (email.split("@")[1] !== s.emailDomain) throw new Error(`${s.emailDomain} 이메일만 이 SSO 로 로그인할 수 있어요.`);
  let u = await db.query.users.findFirst({ where: eq(t.users.email, email) });
  if (u?.banned) throw new Error("이용이 제한된 계정이에요.");
  if (!u) [u] = await db.insert(t.users).values({ email, name: (p.name || email.split("@")[0]!).slice(0, 30), emailVerifiedAt: new Date() }).returning();
  else if (!u.emailVerifiedAt) await db.update(t.users).set({ emailVerifiedAt: new Date() }).where(eq(t.users.id, u.id));
  // SCIM 으로 꺼진 사람은 SSO 로도 다시 들어오지 못한다
  const scim = await db.query.workspaceScimUsers.findFirst({ where: and(eq(t.workspaceScimUsers.workspaceId, s.workspaceId), eq(t.workspaceScimUsers.userId, u!.id)) });
  if (scim && !scim.active) throw new Error("회사에서 이 계정을 사용 중지했어요. 회사 관리자에게 문의해 주세요.");
  const mapped = mappedRole(s.groupRoles, p.groups);
  const m = await db.query.workspaceMembers.findFirst({ where: and(eq(t.workspaceMembers.workspaceId, s.workspaceId), eq(t.workspaceMembers.userId, u!.id)) });
  if (!m) {
    await db.insert(t.workspaceMembers).values({ workspaceId: s.workspaceId, userId: u!.id, role: mapped ?? s.defaultRole }).onConflictDoNothing();
    await audit(s.workspaceId, u!.id, "member.joined_sso", { meta: { role: mapped ?? s.defaultRole }, ip });
  } else if (mapped && m.role !== "OWNER" && m.role !== mapped) {
    await db.update(t.workspaceMembers).set({ role: mapped }).where(eq(t.workspaceMembers.id, m.id));
    await audit(s.workspaceId, null, "member.role_synced", { target: u!.id, meta: { from: m.role, to: mapped }, ip });
  }
  await audit(s.workspaceId, u!.id, method, { ip });
  return u!.id;
}

const asList = (v: unknown): string[] => (Array.isArray(v) ? v : v == null ? [] : [v]).map(String).filter(Boolean).slice(0, 200);

// ───────────── OIDC 흐름 ─────────────
type Discovery = { authorization_endpoint: string; token_endpoint: string; userinfo_endpoint: string; issuer: string };
async function discover(issuer: string): Promise<Discovery> {
  const url = `${issuer}/.well-known/openid-configuration`;
  await assertPublicUrl(url);
  const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r?.ok) throw new Error("SSO 주소(Issuer)에서 설정을 찾지 못했어요. 주소를 확인해 주세요.");
  const d = (await r.json()) as Discovery;
  for (const k of ["authorization_endpoint", "token_endpoint", "userinfo_endpoint"] as const) {
    if (!d[k]) throw new Error("이 SSO 는 필요한 기능(userinfo)을 지원하지 않아요.");
    await assertPublicUrl(d[k]);
  }
  return d;
}

const b64u = (b: Buffer) => b.toString("base64url");

/** SAML 요청 ID 를 쿠키 한 개로만 확인하는 캐시. 다른 요청의 응답이나 IdP 가 먼저 보낸 응답은 받지 않는다 */
function oneShotCache(id?: string, issuedAt?: string): CacheProvider & { saved?: string; savedAt?: string } {
  let used = false;
  const c: CacheProvider & { saved?: string; savedAt?: string } = {
    async saveAsync(key, value) { c.saved = key; c.savedAt = value; return { value, createdAt: Date.now() }; },
    // 응답과 Subject 의 InResponseTo 를 각각 확인하므로 조회는 몇 번이든 된다. 한 번만 쓰는 것은 consume
    async getAsync(key) { return key === id ? issuedAt ?? null : null; },
    async removeAsync() { return null; },
    async consumeAsync(key) { if (used || key !== id) return null; used = true; return issuedAt ?? null; },
    // 같은 assertion 을 두 번 받지 않는다 (서버가 여러 대여도 DB 로 확인)
    async saveIfAbsentAsync(key, _value, expiresAtMs) {
      const r = await db.insert(t.rateLimitBuckets).values({ key: `saml-a:${createHash("sha256").update(key).digest("hex")}`, count: 1, resetAt: new Date(expiresAtMs) })
        .onConflictDoNothing().returning({ key: t.rateLimitBuckets.key });
      return r.length > 0;
    },
  };
  return c;
}

function samlClient(s: SsoRow, cache: CacheProvider) {
  const sp = samlSp();
  return new SAML({
    entryPoint: s.samlEntryPoint!, idpCert: pem(s.samlCert!), idpIssuer: s.issuer,
    issuer: sp.entityId, callbackUrl: sp.acsUrl, audience: sp.entityId,
    wantAssertionsSigned: true, wantAuthnResponseSigned: false,
    validateInResponseTo: ValidateInResponseTo.always, cacheProvider: cache, requestIdExpirationPeriodMs: 10 * 60_000,
    identifierFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress", disableRequestedAuthnContext: true,
    acceptedClockSkewMs: 3 * 60_000, maxAssertionAgeMs: 10 * 60_000, rejectReplayedAssertions: true,
  });
}

/** 회사 이메일로 SSO 시작: 이 도메인의 SSO 가 켜져 있으면 로그인 주소와 쿠키에 넣을 상태값 */
export async function startSso(email: string): Promise<{ url: string; cookie: string; protocol: "oidc" | "saml" }> {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  const s = domain ? await db.query.workspaceSso.findFirst({ where: and(eq(t.workspaceSso.emailDomain, domain), eq(t.workspaceSso.enabled, true)) }) : null;
  if (!s || !(await isEnterprise(s.workspaceId))) throw new Error("이 이메일 도메인은 SSO 를 쓰지 않아요. 이메일과 비밀번호로 로그인해 주세요.");
  const state = b64u(randomBytes(24));
  if (s.protocol === "saml") {
    const cache = oneShotCache();
    const url = await samlClient(s, cache).getAuthorizeUrlAsync(state, { additionalParams: { login_hint: email.trim() } });
    if (!cache.saved) throw new Error("SSO 를 시작하지 못했어요.");
    return { protocol: "saml", url, cookie: encrypt(JSON.stringify({ state, rid: cache.saved, rat: cache.savedAt, ws: s.workspaceId, at: Date.now() })) };
  }
  const d = await discover(s.issuer);
  const nonce = b64u(randomBytes(24)), verifier = b64u(randomBytes(32));
  const challenge = b64u(createHash("sha256").update(verifier).digest());
  const q = new URLSearchParams({
    response_type: "code", client_id: s.clientId ?? "", redirect_uri: accountsUrl("/api/auth/sso/callback"), scope: "openid email profile",
    state, nonce, code_challenge: challenge, code_challenge_method: "S256", login_hint: email.trim(),
  });
  return { protocol: "oidc", url: `${d.authorization_endpoint}?${q}`, cookie: encrypt(JSON.stringify({ state, verifier, ws: s.workspaceId, at: Date.now() })) };
}

function readState<T extends { state: string; ws: string; at: number }>(cookie: string, state: string): T {
  let st: T;
  try { st = JSON.parse(decrypt(cookie)); } catch { throw new Error("로그인 요청이 만료됐어요. 다시 해 주세요."); }
  if (st.state !== state || Date.now() - st.at > 10 * 60_000) throw new Error("로그인 요청이 만료됐어요. 다시 해 주세요.");
  return st;
}

/** OIDC 콜백: 코드 → 토큰 → userinfo. 로그인할 사용자 ID */
export async function finishSso(code: string, state: string, cookie: string, ip?: string): Promise<string> {
  const st = readState<{ state: string; verifier: string; ws: string; at: number }>(cookie, state);
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, st.ws) });
  if (!s?.enabled || s.protocol !== "oidc" || !(await isEnterprise(s.workspaceId))) throw new Error("SSO 가 꺼져 있어요.");
  const d = await discover(s.issuer);
  const tok = await fetch(d.token_endpoint, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000),
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: accountsUrl("/api/auth/sso/callback"), client_id: s.clientId ?? "", client_secret: s.clientSecret ? decrypt(s.clientSecret) : "", code_verifier: st.verifier }),
  }).then((r) => r.json() as Promise<{ access_token?: string; error_description?: string }>).catch(() => ({} as { access_token?: string; error_description?: string }));
  if (!tok.access_token) throw new Error(`SSO 로그인에 실패했어요. ${tok.error_description ?? ""}`.trim());
  type Info = { email?: string; email_verified?: boolean; name?: string; groups?: unknown; roles?: unknown };
  const info = await fetch(d.userinfo_endpoint, { headers: { authorization: `Bearer ${tok.access_token}` }, redirect: "manual", signal: AbortSignal.timeout(8000) })
    .then((r) => r.json() as Promise<Info>).catch(() => ({} as Info));
  if (!info.email || info.email_verified === false) throw new Error("회사 계정의 이메일을 받지 못했어요.");
  return joinBySso(s, { email: info.email, name: info.name, groups: [...asList(info.groups), ...asList(info.roles)] }, "sso.login", ip);
}

const SAML_EMAIL = ["email", "mail", "urn:oid:0.9.2342.19200300.100.1.3", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/upn"];
const SAML_NAME = ["displayName", "name", "http://schemas.microsoft.com/identity/claims/displayname", "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name", "urn:oid:2.16.840.1.113730.3.1.241"];
const SAML_GROUPS = ["groups", "Groups", "memberOf", "http://schemas.microsoft.com/ws/2008/06/identity/claims/groups", "http://schemas.microsoft.com/ws/2008/06/identity/claims/role", "urn:oid:1.3.6.1.4.1.5923.1.5.1.1"];
const pick = (p: Profile, keys: string[]) => keys.map((k) => p[k]).find((v) => v != null && v !== "");

/** SAML 응답(POST)을 확인한다. 서명 · 대상(audience) · 요청 ID · 시간을 모두 본다 */
export async function finishSaml(samlResponse: string, relayState: string, cookie: string, ip?: string): Promise<string> {
  const st = readState<{ state: string; rid: string; rat?: string; ws: string; at: number }>(cookie, relayState);
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, st.ws) });
  if (!s?.enabled || s.protocol !== "saml" || !(await isEnterprise(s.workspaceId))) throw new Error("SSO 가 꺼져 있어요.");
  let profile: Profile | null;
  try { ({ profile } = await samlClient(s, oneShotCache(st.rid, st.rat ?? new Date(st.at).toISOString())).validatePostResponseAsync({ SAMLResponse: samlResponse, RelayState: relayState })); }
  catch (e) { console.warn("[saml]", s.workspaceId, e instanceof Error ? e.message : e); throw new Error("회사 로그인 응답을 확인하지 못했어요. IdP 인증서와 설정을 확인해 주세요."); }
  if (!profile) throw new Error("회사 로그인 응답을 확인하지 못했어요.");
  const email = String(pick(profile, SAML_EMAIL) ?? (profile.nameID?.includes("@") ? profile.nameID : ""));
  if (!email) throw new Error("회사 계정의 이메일을 받지 못했어요. IdP 에서 email 속성을 보내도록 설정해 주세요.");
  const name = pick(profile, SAML_NAME);
  const groups = SAML_GROUPS.flatMap((k) => asList(profile![k]));
  return joinBySso(s, { email, name: name ? String(name) : undefined, groups }, "saml.login", ip);
}

/** Audest(SP) 메타데이터 XML: IdP 에 그대로 올리면 된다 */
export function samlMetadata() {
  const sp = samlSp();
  return new SAML({ issuer: sp.entityId, callbackUrl: sp.acsUrl, idpCert: "unused", wantAssertionsSigned: true, identifierFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress" }).generateServiceProviderMetadata(null);
}

/** 이 이메일이 SSO 로만 로그인해야 하는지 (워크스페이스가 SSO 필수를 켰을 때) */
export async function ssoRequiredFor(email: string): Promise<boolean> {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  if (!domain) return false;
  const s = await db.query.workspaceSso.findFirst({ where: and(eq(t.workspaceSso.emailDomain, domain), eq(t.workspaceSso.enabled, true)) });
  if (!s) return false;
  const ws = await db.query.workspaces.findFirst({ where: eq(t.workspaces.id, s.workspaceId) });
  return ws?.plan === "ENTERPRISE" && ws.ssoEnforced;
}

// ───────────── 인증서 로그인 ─────────────
/** 새 클라이언트 인증서 (.p12, 비밀번호로 보호). 지문만 저장하고 개인키는 저장하지 않는다 */
export async function issueCert(user: { id: string; email: string; name: string }, label: string) {
  if (!(await inEnterprise(user.id))) throw new Error("인증서 로그인은 기업 워크스페이스의 멤버만 쓸 수 있어요.");
  const mine = await db.select({ id: t.userCerts.id }).from(t.userCerts).where(eq(t.userCerts.userId, user.id));
  if (mine.length >= 10) throw new Error("인증서는 10개까지 만들 수 있어요. 안 쓰는 것을 지워 주세요.");
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01" + randomBytes(15).toString("hex");
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + 2 * 365 * 86400_000);
  const attrs = [{ name: "commonName", value: user.email }, { name: "organizationName", value: "Audest client certificate" }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([{ name: "basicConstraints", cA: false }, { name: "keyUsage", digitalSignature: true, keyEncipherment: true }, { name: "extKeyUsage", clientAuth: true }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const der = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), "binary");
  const fingerprint = createHash("sha256").update(der).digest("hex");
  const password = randomToken(9).replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: "3des", friendlyName: `Audest - ${user.email}` });
  const file = Buffer.from(forge.asn1.toDer(p12).getBytes(), "binary");
  const [row] = await db.insert(t.userCerts).values({ userId: user.id, fingerprint, name: label.slice(0, 40) || "인증서" }).returning({ id: t.userCerts.id });
  return { id: row!.id, file: file.toString("base64"), password, fingerprint };
}

/** 인증서 지문 → 사용자 ID */
export async function certLogin(fingerprintRaw: string): Promise<string | null> {
  const fp = fingerprintRaw.toLowerCase().replace(/[^0-9a-f]/g, "");
  if (fp.length !== 64) return null;
  const c = await db.query.userCerts.findFirst({ where: eq(t.userCerts.fingerprint, fp) });
  if (!c || !(await inEnterprise(c.userId))) return null;
  await db.update(t.userCerts).set({ lastUsedAt: new Date() }).where(eq(t.userCerts.id, c.id));
  return c.userId;
}
