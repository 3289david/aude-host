// 기업 로그인
// 1) 회사 SSO: OpenID Connect (Google Workspace · Microsoft Entra ID · Okta · Keycloak 등). 회사 이메일 도메인을 DNS TXT 로 확인한 워크스페이스만.
//    처음 로그인하는 직원은 계정을 만들고 워크스페이스에 멤버로 넣는다 (JIT).
// 2) 인증서 로그인: Audest 가 만든 클라이언트 인증서(.p12)를 브라우저에 설치하고, 인증서 전용 주소로 들어오면 지문으로 로그인.
import { resolveTxt } from "node:dns/promises";
import { createHash, randomBytes } from "node:crypto";
import forge from "node-forge";
import { db, t, eq, and } from "@aude/db";
import { encrypt, decrypt, randomToken } from "./security";
import { assertPublicUrl } from "./netGuard";
import { wsAccess, audit, requireEnterprise, isEnterprise, inEnterprise } from "./workspaces";
import { accountsUrl } from "./env";

// ───────────── SSO 설정 ─────────────
const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const PUBLIC_MAIL = new Set(["gmail.com", "naver.com", "daum.net", "hanmail.net", "kakao.com", "outlook.com", "hotmail.com", "icloud.com", "yahoo.com", "nate.com"]);

export async function ssoSettings(workspaceId: string, user: { id: string }) {
  await wsAccess(workspaceId, user, "ADMIN");
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  return {
    callbackUrl: accountsUrl("/api/auth/sso/callback"),
    sso: s ? { issuer: s.issuer, clientId: s.clientId, emailDomain: s.emailDomain, enabled: s.enabled, verified: !!s.domainVerifiedAt, txtName: `_audest.${s.emailDomain}`, txtValue: `audest-verify=${s.verifyToken}` } : null,
  };
}

export async function saveSso(workspaceId: string, user: { id: string }, input: { issuer: string; clientId: string; clientSecret?: string; emailDomain: string }) {
  await wsAccess(workspaceId, user, "ADMIN");
  await requireEnterprise(workspaceId);
  const domain = input.emailDomain.trim().toLowerCase().replace(/^@/, "");
  if (!DOMAIN_RE.test(domain)) throw new Error("회사 이메일 도메인을 확인해 주세요. (예: company.co.kr)");
  if (PUBLIC_MAIL.has(domain)) throw new Error("누구나 쓰는 메일 도메인은 SSO 에 쓸 수 없어요. 회사 도메인을 적어 주세요.");
  const issuer = input.issuer.trim().replace(/\/$/, "");
  await assertPublicUrl(issuer);
  await discover(issuer); // 주소가 맞는지 먼저 확인
  const cur = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, workspaceId) });
  const taken = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.emailDomain, domain) });
  if (taken && taken.workspaceId !== workspaceId) throw new Error("이 도메인은 다른 워크스페이스가 이미 쓰고 있어요.");
  const secret = input.clientSecret?.trim();
  if (!cur && !secret) throw new Error("Client Secret 을 적어 주세요.");
  const domainChanged = cur && cur.emailDomain !== domain;
  const values = {
    issuer, clientId: input.clientId.trim(), emailDomain: domain,
    ...(secret ? { clientSecret: encrypt(secret) } : {}),
    ...(domainChanged || !cur ? { verifyToken: randomToken(12).replace(/[^A-Za-z0-9]/g, ""), domainVerifiedAt: null, enabled: false } : {}),
  };
  if (cur) await db.update(t.workspaceSso).set(values).where(eq(t.workspaceSso.workspaceId, workspaceId));
  else await db.insert(t.workspaceSso).values({ workspaceId, clientSecret: encrypt(secret!), verifyToken: values.verifyToken!, ...values });
  await audit(workspaceId, user.id, "sso.updated", { meta: { issuer, emailDomain: domain } });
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

/** 회사 이메일로 SSO 시작: 이 도메인의 SSO 가 켜져 있으면 로그인 주소와 쿠키에 넣을 상태값 */
export async function startSso(email: string) {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  const s = domain ? await db.query.workspaceSso.findFirst({ where: and(eq(t.workspaceSso.emailDomain, domain), eq(t.workspaceSso.enabled, true)) }) : null;
  if (!s || !(await isEnterprise(s.workspaceId))) throw new Error("이 이메일 도메인은 SSO 를 쓰지 않아요. 이메일과 비밀번호로 로그인해 주세요.");
  const d = await discover(s.issuer);
  const state = b64u(randomBytes(24)), nonce = b64u(randomBytes(24)), verifier = b64u(randomBytes(32));
  const challenge = b64u(createHash("sha256").update(verifier).digest());
  const q = new URLSearchParams({
    response_type: "code", client_id: s.clientId, redirect_uri: accountsUrl("/api/auth/sso/callback"), scope: "openid email profile",
    state, nonce, code_challenge: challenge, code_challenge_method: "S256", login_hint: email.trim(),
  });
  return { url: `${d.authorization_endpoint}?${q}`, cookie: encrypt(JSON.stringify({ state, verifier, ws: s.workspaceId, at: Date.now() })) };
}

/** 콜백: 코드 → 토큰 → userinfo. 로그인할 사용자 ID */
export async function finishSso(code: string, state: string, cookie: string, ip?: string): Promise<string> {
  let st: { state: string; verifier: string; ws: string; at: number };
  try { st = JSON.parse(decrypt(cookie)); } catch { throw new Error("로그인 요청이 만료됐어요. 다시 해 주세요."); }
  if (st.state !== state || Date.now() - st.at > 10 * 60_000) throw new Error("로그인 요청이 만료됐어요. 다시 해 주세요.");
  const s = await db.query.workspaceSso.findFirst({ where: eq(t.workspaceSso.workspaceId, st.ws) });
  if (!s?.enabled || !(await isEnterprise(s.workspaceId))) throw new Error("SSO 가 꺼져 있어요.");
  const d = await discover(s.issuer);
  const tok = await fetch(d.token_endpoint, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000),
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: accountsUrl("/api/auth/sso/callback"), client_id: s.clientId, client_secret: decrypt(s.clientSecret), code_verifier: st.verifier }),
  }).then((r) => r.json() as Promise<{ access_token?: string; error_description?: string }>).catch(() => ({} as { access_token?: string; error_description?: string }));
  if (!tok.access_token) throw new Error(`SSO 로그인에 실패했어요. ${tok.error_description ?? ""}`.trim());
  const info = await fetch(d.userinfo_endpoint, { headers: { authorization: `Bearer ${tok.access_token}` }, redirect: "manual", signal: AbortSignal.timeout(8000) })
    .then((r) => r.json() as Promise<{ email?: string; email_verified?: boolean; name?: string }>).catch(() => ({} as { email?: string; email_verified?: boolean; name?: string }));
  const email = info.email?.toLowerCase().trim();
  if (!email || info.email_verified === false) throw new Error("회사 계정의 이메일을 받지 못했어요.");
  if (email.split("@")[1] !== s.emailDomain) throw new Error(`${s.emailDomain} 이메일만 이 SSO 로 로그인할 수 있어요.`);
  let u = await db.query.users.findFirst({ where: eq(t.users.email, email) });
  if (u?.banned) throw new Error("이용이 제한된 계정이에요.");
  if (!u) [u] = await db.insert(t.users).values({ email, name: (info.name ?? email.split("@")[0]!).slice(0, 30), emailVerifiedAt: new Date() }).returning();
  else if (!u.emailVerifiedAt) await db.update(t.users).set({ emailVerifiedAt: new Date() }).where(eq(t.users.id, u.id));
  await db.insert(t.workspaceMembers).values({ workspaceId: s.workspaceId, userId: u!.id, role: "MEMBER" }).onConflictDoNothing();
  await audit(s.workspaceId, u!.id, "sso.login", { ip });
  return u!.id;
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
