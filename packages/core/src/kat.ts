// 코리아AI텔(koreaaitel.com) 휴대폰 인증 API v2
// - 문자로 코드 받기(sms) · 전화로 코드 듣기(call): 사용자가 받은 코드를 /check 로 맞춰 본다
// - 내가 문자 보내기(sms_inbound) · 내가 전화 걸기(call_inbound): 사용자가 우리 번호로 보내고, 결과는 웹훅(또는 상태 조회)으로 온다
// 웹훅은 X-Signature = base64(HMAC-SHA256(서명 키, URL + 정렬한 키값)) 로 확인한다
import { createHmac } from "node:crypto";
import { safeEqual } from "./security";
import { apiUrl } from "./env";

const BASE = "https://api.koreaaitel.com";
export type KatChannel = "sms" | "call" | "sms_inbound" | "call_inbound";
export const KAT_CHANNELS: KatChannel[] = ["sms", "call", "sms_inbound", "call_inbound"];
export const katReady = () => !!process.env.KAT_API_KEY;
/** 쓸 수 있는 방법 (KAT_METHODS 로 줄일 수 있다. 내가 전화 걸기는 인증용 번호가 있어야 해서 따로 켠다) */
export const katMethods = (): KatChannel[] => {
  const want = (process.env.KAT_METHODS ?? "sms,call,sms_inbound").split(",").map((x) => x.trim()) as KatChannel[];
  return want.filter((x) => KAT_CHANNELS.includes(x));
};

export type KatVerification = {
  verificationId: string; status: string; channel: KatChannel; to: string; from: string | null; codeLength: number; remainingAttempts: number;
  expiresAt: string; createdAt: string; verifiedAt: string | null;
  instruction: { type?: string; sendTo?: string; body?: string; callTo?: string; code?: string; deadline?: string } | null;
};

const MSG: Record<string, string> = {
  invalid_phone: "휴대폰 번호를 다시 확인해 주세요.",
  rate_limited: "조금 뒤에 다시 해 주세요. 같은 번호는 1분에 한 번 보낼 수 있어요.",
  verification_expired: "시간이 지났어요. 처음부터 다시 해 주세요.",
  max_attempts_reached: "코드를 여러 번 틀렸어요. 처음부터 다시 해 주세요.",
  already_verified: "이미 끝난 인증이에요.",
  check_not_supported: "이 방법은 코드를 넣지 않아도 돼요.",
  recipient_blocked: "이 번호로는 보낼 수 없어요. 다른 방법을 골라 주세요.",
  messaging_blocked: "지금은 문자를 보낼 수 없어요. 다른 방법을 골라 주세요.",
  no_number: "지금은 이 방법을 쓸 수 없어요. 다른 방법을 골라 주세요.",
  quota_exceeded: "지금은 이 방법을 쓸 수 없어요. 다른 방법을 골라 주세요.",
};

export class KatError extends Error { constructor(message: string, public status: number, public code?: string) { super(message); } }

async function kat<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
  const key = process.env.KAT_API_KEY;
  if (!key) throw new KatError("휴대폰 인증이 아직 준비되지 않았어요.", 503);
  const r = await fetch(`${BASE}${path}`, {
    method, signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${key}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!r) throw new KatError("인증 서비스에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.", 502);
  const d = (await r.json().catch(() => ({}))) as T & { code?: string; error?: string };
  if (r.ok) return d;
  const code = d.code ?? "";
  console.warn("[kat]", r.status, code, d.error);
  throw new KatError(MSG[code] ?? (r.status === 429 ? MSG.rate_limited! : "휴대폰 인증 중 문제가 생겼어요. 잠시 뒤 다시 해 주세요."), r.status, code);
}

export const katCreate = (p: { to: string; channel: KatChannel; ttlSeconds?: number; idempotencyKey?: string }) =>
  kat<KatVerification>("POST", "/v2/verifications", {
    to: p.to, channel: p.channel, codeLength: 6, ttlSeconds: p.ttlSeconds ?? 300, locale: "ko",
    templateVariables: { 서비스명: "Audest" }, ...(process.env.KAT_FROM ? { from: process.env.KAT_FROM } : {}), ...(p.idempotencyKey ? { idempotencyKey: p.idempotencyKey } : {}),
  });
export const katGet = (id: string) => kat<KatVerification>("GET", `/v2/verifications/${encodeURIComponent(id)}`);
export const katCheck = (id: string, code: string) => kat<{ verificationId: string; status: string; valid: boolean; remainingAttempts: number; verifiedAt: string | null }>("POST", `/v2/verifications/${encodeURIComponent(id)}/check`, { code });
export const katCancel = (id: string) => kat("DELETE", `/v2/verifications/${encodeURIComponent(id)}`).catch(() => undefined);

/** 웹훅 서명 확인 + 오래된 요청 거절 (-30초 ~ 15분) */
export function katWebhookOk(params: Record<string, string>, signature: string | null) {
  const secret = process.env.KAT_WEBHOOK_SIGNING_SECRET;
  if (!secret || !signature) return false;
  const url = process.env.KAT_WEBHOOK_URL ?? apiUrl("/phone/kat");
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  if (!safeEqual(createHmac("sha256", secret).update(data).digest("base64"), signature)) return false;
  const age = Date.now() - Date.parse(params.Timestamp ?? "");
  return age > -30_000 && age < 15 * 60_000;
}
