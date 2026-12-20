// 휴대폰 본인인증: PortOne(구 아임포트) V1 본인인증 결과 조회 · 코리아AI텔 번호 인증
// 프론트에서 IMP.certification() 으로 imp_uid 를 받고, 서버에서 결과를 검증한다.
import { db, t, eq, and, ne } from "@aude/db";
import { env } from "./env";
import { sha256 } from "./security";
import { sealPhone } from "./sms";

async function portoneToken(): Promise<string> {
  const res = await fetch("https://api.iamport.kr/users/getToken", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imp_key: env("PORTONE_API_KEY"), imp_secret: env("PORTONE_API_SECRET") }),
  });
  const data = (await res.json()) as { code: number; message: string | null; response?: { access_token: string } };
  if (data.code !== 0 || !data.response) throw new Error(`PortOne 토큰 발급 실패: ${data.message}`);
  return data.response.access_token;
}

export type CertResult = { certified: boolean; name: string; phone: string; birthday: string; unique_key: string; gender: string | null };

export async function fetchCertification(impUid: string): Promise<CertResult> {
  const token = await portoneToken();
  const res = await fetch(`https://api.iamport.kr/certifications/${encodeURIComponent(impUid)}`, { headers: { Authorization: token } });
  const data = (await res.json()) as { code: number; message: string | null; response?: CertResult };
  if (data.code !== 0 || !data.response) throw new Error(`본인인증 조회 실패: ${data.message}`);
  return data.response;
}

/** 다른 번호로 다시 인증하면 문자 관리에 새 번호를 넣을 수 있게 표시를 비운다 */
async function changed(userId: string, phoneHash: string) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { phoneHash: true } });
  return u?.phoneHash === phoneHash ? {} : { smsLineAt: null };
}

/** 인증 결과를 사용자에 연결. 같은 CI 가 다른 계정에 있으면 알트로 간주하고 거부 */
export async function completePhoneVerification(userId: string, impUid: string, purpose: string) {
  const prior = await db.query.phoneVerifications.findFirst({ where: eq(t.phoneVerifications.impUid, impUid) });
  if (prior) throw new Error("이미 사용된 인증이에요.");
  const r = await fetchCertification(impUid);
  if (!r.certified) throw new Error("본인인증이 완료되지 않았어요.");
  const ciHash = sha256(`ci:${r.unique_key}`);
  const phoneHash = sha256(`phone:${r.phone.replace(/\D/g, "")}`);
  const other = await db.query.users.findFirst({ where: and(eq(t.users.ciHash, ciHash), ne(t.users.id, userId)) });
  await db.insert(t.phoneVerifications).values({ impUid, userId, purpose, ciHash, phoneHash, verifiedAt: new Date() });
  if (other) throw new Error("이미 다른 계정에서 인증된 명의예요. 고객센터에 문의하세요.");
  await db.update(t.users).set({ ciHash, phoneHash, phoneVerifiedAt: new Date(), phoneEnc: sealPhone(r.phone), ...(await changed(userId, phoneHash)) }).where(eq(t.users.id, userId));
  await (await import("./phoneIvr")).addVerifiedLine(userId, r.phone).catch((e) => console.error("[phone] 자동 등록", e));
  return { ok: true };
}

// ───── 휴대폰 번호 인증 (코리아AI텔): 문자 · 전화 · 내가 문자 보내기 · 내가 전화 걸기 ─────
// 시작하면 인증 ID 를 암호화한 토큰을 주고, 끝낼 때 그 토큰(+ 받은 코드)을 받는다. 토큰은 이 계정 · 이 번호에만 쓸 수 있다.
import { katCreate, katGet, katCheck, katCancel, katMethods, KatError, type KatChannel } from "./kat";
import { encrypt, decrypt } from "./security";

type Pending = { vid: string; phone: string; userId: string; method: KatChannel; at: number };
const TOKEN_MS = 15 * 60_000;

export const phoneMethods = () => katMethods();

/** 1단계: 고른 방법으로 인증을 시작한다 */
export async function startPhoneVerification(userId: string, phoneNumber: string, method: KatChannel = "sms") {
  const phone = phoneNumber.replace(/\D/g, "");
  if (!/^010\d{8}$/.test(phone)) throw new Error("010 으로 시작하는 휴대폰 번호 11자리를 넣어 주세요.");
  if (!katMethods().includes(method)) throw new Error("지금은 이 방법을 쓸 수 없어요. 다른 방법을 골라 주세요.");
  const phoneHash = sha256(`phone:${phone}`);
  const other = await db.query.users.findFirst({ where: and(eq(t.users.phoneHash, phoneHash), ne(t.users.id, userId)), columns: { id: true } });
  if (other) throw new Error("이 번호는 이미 다른 계정에서 인증했어요. 고객센터에 문의해 주세요.");
  const inbound = method === "sms_inbound" || method === "call_inbound";
  const v = await katCreate({ to: phone, channel: method, ttlSeconds: inbound ? 600 : 300 });
  const token = encrypt(JSON.stringify({ vid: v.verificationId, phone, userId, method, at: Date.now() } satisfies Pending));
  const i = v.instruction;
  return {
    token, method, codeLength: v.codeLength, expiresAt: v.expiresAt,
    // 내가 보내는 방법: 어디로 무엇을 보내는지
    instruction: inbound && i ? { sendTo: i.sendTo ?? null, body: i.body ?? null, callTo: i.callTo ?? null, code: i.code ?? null, deadline: i.deadline ?? v.expiresAt } : null,
  };
}

function readPending(userId: string, token: string): Pending {
  let p: Pending;
  try { p = JSON.parse(decrypt(token)); } catch { throw new Error("인증을 처음부터 다시 해 주세요."); }
  if (p.userId !== userId || Date.now() - p.at > TOKEN_MS) throw new Error("인증을 처음부터 다시 해 주세요.");
  return p;
}

/** 2단계: 코드를 맞춰 보거나(문자 · 전화), 사용자가 보낸 것이 도착했는지 본다(내가 보내기). 아직이면 { pending: true } */
export async function finishPhoneVerification(userId: string, token: string, code?: string): Promise<{ ok: true } | { pending: true; message: string }> {
  const p = readPending(userId, token);
  const key = `kat:${p.vid}`;
  const prior = await db.query.phoneVerifications.findFirst({ where: eq(t.phoneVerifications.impUid, key) });
  if (prior && prior.userId !== userId) throw new Error("이미 사용된 인증이에요.");
  if (!prior) {
    if (p.method === "sms" || p.method === "call") {
      if (!code?.trim()) throw new Error("받은 숫자를 넣어 주세요.");
      const r = await katCheck(p.vid, code).catch((e) => { throw new Error(e instanceof KatError ? e.message : "확인하지 못했어요."); });
      if (!r.valid) throw new Error(r.remainingAttempts > 0 ? `숫자가 맞지 않아요. ${r.remainingAttempts}번 더 해 볼 수 있어요.` : "여러 번 틀렸어요. 처음부터 다시 해 주세요.");
    } else {
      const v = await katGet(p.vid).catch((e) => { throw new Error(e instanceof KatError ? e.message : "확인하지 못했어요."); });
      const hooked = await db.query.rateLimitBuckets.findFirst({ where: eq(t.rateLimitBuckets.key, `kat-ok:${p.vid}`) });
      const done = v.status === "verified" || !!v.verifiedAt || !!hooked;
      if (!done) {
        if (v.status === "expired" || v.status === "failed" || v.status === "canceled") throw new Error("시간이 지났어요. 처음부터 다시 해 주세요.");
        return { pending: true, message: p.method === "sms_inbound" ? "아직 문자가 오지 않았어요." : "아직 전화가 오지 않았어요." };
      }
      if (v.to.replace(/\D/g, "").replace(/^82/, "0") !== p.phone) throw new Error("인증한 번호가 맞지 않아요. 처음부터 다시 해 주세요.");
    }
  }
  const phoneHash = sha256(`phone:${p.phone}`);
  const other = await db.query.users.findFirst({ where: and(eq(t.users.phoneHash, phoneHash), ne(t.users.id, userId)) });
  if (!prior) await db.insert(t.phoneVerifications).values({ impUid: key, userId, purpose: `kat:${p.method}`, phoneHash, verifiedAt: new Date() });
  if (other) throw new Error("이 번호는 이미 다른 계정에서 인증했어요. 고객센터에 문의해 주세요.");
  await db.update(t.users).set({ phoneHash, phoneVerifiedAt: new Date(), phoneEnc: sealPhone(p.phone), ...(await changed(userId, phoneHash)) }).where(eq(t.users.id, userId));
  await (await import("./phoneIvr")).addVerifiedLine(userId, p.phone).catch((e) => console.error("[phone] 자동 등록", e));
  return { ok: true };
}

/** 그만두기 (다른 방법으로 바꿀 때) */
export async function cancelPhoneVerification(userId: string, token: string) {
  const p = readPending(userId, token);
  await katCancel(p.vid);
}

/** 웹훅: 인증 끝 표시 (내가 보내기 방법은 결과가 여기로 온다) */
export async function markKatVerified(verificationId: string) {
  if (!/^VE[\w-]{4,60}$/.test(verificationId)) return;
  await db.insert(t.rateLimitBuckets).values({ key: `kat-ok:${verificationId}`, count: 1, resetAt: new Date(Date.now() + 3600_000) }).onConflictDoNothing();
}
