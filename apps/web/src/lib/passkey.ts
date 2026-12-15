import "server-only";
import { cookies } from "next/headers";
import {
  generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse,
  type RegistrationResponseJSON, type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import { db, t, eq } from "@aude/db";
import { APP_NAME } from "@aude/core/env";
import { HttpError } from "./http";
import { cookieDomain } from "./session";

/**
 * 패스키 (지문 · 얼굴 · 기기 잠금으로 로그인).
 * rpID 는 로그인 쿠키와 같은 상위 도메인(audest.kr)이라 audest.kr 와 dash.audest.kr 어디서든 쓸 수 있다. 로컬은 localhost.
 * 문제(challenge)는 5분짜리 httpOnly 쿠키에 두고, 응답 안의 문제와 맞는지 확인한다.
 */
const host = (u?: string) => { try { return u ? new URL(u) : null; } catch { return null; } };
function rp() {
  const app = host(process.env.APP_URL ?? "http://localhost:3000")!;
  const rpID = cookieDomain()?.replace(/^\./, "") ?? app.hostname;
  const origins = [app.origin, host(process.env.MARKETING_URL)?.origin, host(process.env.ACCOUNTS_URL)?.origin].filter((x): x is string => !!x);
  return { rpID, origins };
}

const REG = "aude_pk_reg", AUTH = "aude_pk_auth";
async function keep(name: string, challenge: string) {
  (await cookies()).set(name, challenge, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/api/auth/passkey", maxAge: 300 });
}
async function take(name: string) {
  const jar = await cookies();
  const v = jar.get(name)?.value;
  jar.delete({ name, path: "/api/auth/passkey" });
  if (!v) throw new HttpError(400, "시간이 지났어요. 다시 해 주세요.");
  return v;
}
const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");

export async function registrationOptions(user: { id: string; email: string; name: string }) {
  const { rpID } = rp();
  const mine = await db.select().from(t.passkeys).where(eq(t.passkeys.userId, user.id));
  const opts = await generateRegistrationOptions({
    rpName: APP_NAME, rpID, userName: user.email, userDisplayName: user.name, userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    excludeCredentials: mine.map((p) => ({ id: p.credentialId, transports: p.transports ?? undefined })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  await keep(REG, opts.challenge);
  return opts;
}

export async function registerPasskey(userId: string, response: RegistrationResponseJSON, name: string) {
  const { rpID, origins } = rp();
  const expectedChallenge = await take(REG);
  const r = await verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin: origins, expectedRPID: rpID }).catch(() => null);
  if (!r?.verified) throw new HttpError(400, "패스키를 등록하지 못했어요. 다시 해 주세요.");
  const c = r.registrationInfo.credential;
  const [row] = await db.insert(t.passkeys).values({
    userId, credentialId: c.id, publicKey: b64u(c.publicKey), counter: c.counter, transports: c.transports ?? null, name: name.slice(0, 40) || "패스키",
  }).onConflictDoNothing().returning({ id: t.passkeys.id });
  if (!row) throw new HttpError(400, "이미 등록한 패스키예요.");
  return row;
}

export async function authenticationOptions() {
  const { rpID } = rp();
  const opts = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
  await keep(AUTH, opts.challenge);
  return opts;
}

/** 로그인: 맞으면 사용자 ID */
export async function verifyPasskeyLogin(response: AuthenticationResponseJSON): Promise<string> {
  const { rpID, origins } = rp();
  const expectedChallenge = await take(AUTH);
  const pk = await db.query.passkeys.findFirst({ where: eq(t.passkeys.credentialId, response.id) });
  if (!pk) throw new HttpError(400, "등록되지 않은 패스키예요. 계정 › 보안에서 먼저 등록해 주세요.");
  const r = await verifyAuthenticationResponse({
    response, expectedChallenge, expectedOrigin: origins, expectedRPID: rpID,
    credential: { id: pk.credentialId, publicKey: new Uint8Array(Buffer.from(pk.publicKey, "base64url")), counter: pk.counter, transports: pk.transports ?? undefined },
  }).catch(() => null);
  if (!r?.verified) throw new HttpError(401, "패스키를 확인하지 못했어요.");
  await db.update(t.passkeys).set({ counter: r.authenticationInfo.newCounter, lastUsedAt: new Date() }).where(eq(t.passkeys.id, pk.id));
  return pk.userId;
}
