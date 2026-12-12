import "server-only";
import { createHmac } from "node:crypto";
import { createChallenge, randomInt, verifySolution, type Challenge, type Solution } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/pbkdf2";
import { db, t } from "@aude/db";
import { HttpError } from "./http";

/**
 * Altcha 캡챠: 그림 고르기 없이 브라우저가 1초쯤 계산(작업 증명)을 해서 사람인지 확인한다. 외부 서비스 없이 우리 서버만 쓴다.
 * 비밀값: ALTCHA_HMAC_KEY (없으면 ENCRYPTION_KEY 에서 만든다). ALTCHA_DISABLED=true 면 검사하지 않는다 (자동 테스트용).
 */
const ALGORITHM = "PBKDF2/SHA-256";
const TTL_MS = 10 * 60_000;

function secrets() {
  const base = process.env.ALTCHA_HMAC_KEY || process.env.ENCRYPTION_KEY;
  if (!base) throw new Error("환경변수 ALTCHA_HMAC_KEY 이(가) 설정되지 않았어요.");
  const derive = (label: string) => createHmac("sha256", base).update(`altcha:${label}`).digest("hex");
  return { sig: derive("signature"), key: derive("key") };
}

export const captchaOff = () => process.env.ALTCHA_DISABLED === "true";

/** 위젯이 받아 갈 문제 */
export async function newChallenge(): Promise<Challenge> {
  const s = secrets();
  return createChallenge({
    algorithm: ALGORITHM,
    // 계산량 = cost × counter. 5,000 × 5,000~10,000 은 빠른 PC 에서도 5초가 걸려서 휴대폰엔 너무 길었다.
    // 1,000 × 2,000~5,000 이면 PC 0.5초 · 휴대폰 1~3초 정도 (봇 막기는 횟수 제한이 함께 한다)
    cost: 1_000,
    counter: randomInt(2_000, 5_000),
    deriveKey,
    expiresAt: new Date(Date.now() + TTL_MS),
    hmacSignatureSecret: s.sig,
    hmacKeySignatureSecret: s.key,
  });
}

/** 요청에 붙어 온 풀이를 확인한다. 틀렸거나, 기간이 지났거나, 이미 한 번 쓴 풀이면 오류 */
export async function requireCaptcha(payload: string | undefined | null) {
  if (captchaOff()) return;
  const fail = (m = "사람인지 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.") => new HttpError(400, m);
  if (!payload || payload.length > 8000) throw fail("사람인지 확인하는 중이에요. 잠시 뒤 다시 눌러 주세요.");
  let p: { challenge?: Challenge; solution?: Solution };
  try { p = JSON.parse(Buffer.from(payload, "base64").toString("utf8")); } catch { throw fail(); }
  if (!p?.challenge?.signature || !p.solution) throw fail();
  const s = secrets();
  const r = await verifySolution({ challenge: p.challenge, solution: p.solution, deriveKey, hmacSignatureSecret: s.sig, hmacKeySignatureSecret: s.key }).catch(() => null);
  if (!r?.verified) throw fail(r?.expired ? "확인 시간이 지났어요. 다시 눌러 주세요." : undefined);
  // 같은 풀이를 두 번 쓰지 못하게 (문제의 서명으로 한 번만)
  const used = await db.insert(t.rateLimitBuckets)
    .values({ key: `altcha:${p.challenge.signature}`, count: 1, resetAt: new Date(Date.now() + TTL_MS) })
    .onConflictDoNothing().returning({ key: t.rateLimitBuckets.key });
  if (!used.length) throw fail("이미 쓴 확인이에요. 다시 눌러 주세요.");
}
