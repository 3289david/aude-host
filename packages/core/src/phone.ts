// 휴대폰 본인인증: PortOne(구 아임포트) V1 본인인증 결과 조회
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

// ───── 옥토모(OCTOMO) 문자 인증: 사용자가 휴대폰으로 인증 문자를 보내면 번호 소유가 확인된다 ─────
// https://octomo.octoverse.kr/api-docs/sdk/backend/

const OCTOMO = "https://api.octoverse.kr/octomo/v1";

async function octomo<T>(path: string, body: unknown): Promise<T> {
  const key = process.env.OCTOMO_API_KEY;
  if (!key) throw new Error("휴대폰 인증이 아직 준비되지 않았어요.");
  const res = await fetch(`${OCTOMO}${path}`, {
    method: "POST",
    headers: { Authorization: `Octomo ${key}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return (await res.json()) as T;
  // 상태 코드로만 나눈다 (옥토모 문서 권장)
  const msg: Record<number, string> = {
    400: "휴대폰 번호를 다시 확인해 주세요. (010 으로 시작하는 11자리)",
    404: "인증을 처음부터 다시 해 주세요.",
    409: "아직 문자가 오지 않았어요. 문자를 보냈다면 잠시 뒤 다시 눌러 주세요.",
    410: "시간이 지났어요. 처음부터 다시 해 주세요.",
    429: "잠시 뒤 다시 시도해 주세요.",
  };
  throw Object.assign(new Error(msg[res.status] ?? "휴대폰 인증 중 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요."), { status: res.status });
}

/** 1단계: 번호를 받아 인증을 시작한다. 사용자는 code 를 receiver 로 문자 보낸다 */
export async function startPhoneVerification(phoneNumber: string) {
  const phone = phoneNumber.replace(/\D/g, "");
  if (!/^010\d{8}$/.test(phone)) throw new Error("010 으로 시작하는 휴대폰 번호 11자리를 넣어 주세요.");
  const r = await octomo<{ verificationToken: string; verificationCode: string; receiver: string; expiresAt: number }>("/public/sdk/verifications", { phoneNumber: phone });
  return { token: r.verificationToken, code: r.verificationCode, receiver: r.receiver, expiresAt: r.expiresAt };
}

/** 2단계: 문자가 도착했는지 확인하고 계정에 연결한다. 같은 번호는 한 계정에만 */
export async function finishPhoneVerification(userId: string, token: string) {
  const r = await octomo<{ status: string; phoneNumber: string; verificationId: string }>("/public/sdk/verifications/consume", { verificationToken: token });
  if (r.status !== "consumed" || !r.phoneNumber) throw new Error("휴대폰 인증이 끝나지 않았어요.");
  const key = `octomo:${r.verificationId}`;
  const prior = await db.query.phoneVerifications.findFirst({ where: eq(t.phoneVerifications.impUid, key) });
  if (prior && prior.userId !== userId) throw new Error("이미 사용된 인증이에요.");
  const phoneHash = sha256(`phone:${r.phoneNumber.replace(/\D/g, "")}`);
  const other = await db.query.users.findFirst({ where: and(eq(t.users.phoneHash, phoneHash), ne(t.users.id, userId)) });
  if (!prior) await db.insert(t.phoneVerifications).values({ impUid: key, userId, purpose: "octomo", phoneHash, verifiedAt: new Date() });
  if (other) throw new Error("이 번호는 이미 다른 계정에서 인증했어요. 고객센터에 문의해 주세요.");
  await db.update(t.users).set({ phoneHash, phoneVerifiedAt: new Date(), phoneEnc: sealPhone(r.phoneNumber), ...(await changed(userId, phoneHash)) }).where(eq(t.users.id, userId));
  await (await import("./phoneIvr")).addVerifiedLine(userId, r.phoneNumber).catch((e) => console.error("[phone] 자동 등록", e));
  return { ok: true };
}
