// 휴대폰 본인인증: PortOne(구 아임포트) V1 본인인증 결과 조회
// 프론트에서 IMP.certification() 으로 imp_uid 를 받고, 서버에서 결과를 검증한다.
import { db, t, eq, and, ne } from "@aude/db";
import { env } from "./env";
import { sha256 } from "./security";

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

/** 인증 결과를 사용자에 연결. 같은 CI 가 다른 계정에 있으면 알트로 간주하고 거부 */
export async function completePhoneVerification(userId: string, impUid: string, purpose: string) {
  const prior = await db.query.phoneVerifications.findFirst({ where: eq(t.phoneVerifications.impUid, impUid) });
  if (prior) throw new Error("이미 사용된 인증입니다.");
  const r = await fetchCertification(impUid);
  if (!r.certified) throw new Error("본인인증이 완료되지 않았습니다.");
  const ciHash = sha256(`ci:${r.unique_key}`);
  const phoneHash = sha256(`phone:${r.phone.replace(/\D/g, "")}`);
  const other = await db.query.users.findFirst({ where: and(eq(t.users.ciHash, ciHash), ne(t.users.id, userId)) });
  await db.insert(t.phoneVerifications).values({ impUid, userId, purpose, ciHash, phoneHash, verifiedAt: new Date() });
  if (other) throw new Error("이미 다른 계정에서 인증된 명의입니다. 고객센터에 문의하세요.");
  await db.update(t.users).set({ ciHash, phoneHash, phoneVerifiedAt: new Date() }).where(eq(t.users.id, userId));
  return { ok: true };
}
