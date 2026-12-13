import type { NextRequest } from "next/server";
import { handleCall, handleStep, verifyTwilio } from "@aude/core/phoneIvr";
import { appUrl } from "@aude/core/env";
import { safeEqual } from "@aude/core/security";
import { rateLimit } from "@/lib/http";

/**
 * 070 전화 음성 웹훅 (Twilio 호환 TwiML). 음성 서비스의 "전화가 오면" 주소를 https://dash.audest.kr/api/phone/voice 로 둔다.
 *  - Twilio: X-Twilio-Signature 로 확인 (TWILIO_AUTH_TOKEN)
 *  - 그 밖의 호환 서비스: 주소 끝에 ?key=<PHONE_WEBHOOK_KEY> 를 붙인다
 */
const twiml = (x: string) => new Response(x, { headers: { "content-type": "text/xml; charset=utf-8" } });

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const params: Record<string, string> = {};
  form?.forEach((v, k) => { if (typeof v === "string") params[k] = v; });
  const base = appUrl("/api/phone/voice");
  const key = req.nextUrl.searchParams.get("key") ?? "";
  // 서명 확인에는 웹훅으로 실제 불린 주소(쿼리 포함)를 쓴다
  const called = `${base}${req.nextUrl.search}`;
  const okTwilio = verifyTwilio(called, params, req.headers.get("x-twilio-signature") ?? "");
  const okKey = !!process.env.PHONE_WEBHOOK_KEY && safeEqual(key, process.env.PHONE_WEBHOOK_KEY);
  if (!okTwilio && !okKey) return new Response("forbidden", { status: 403 });
  const from = params.From ?? params.Caller ?? "";
  try { await rateLimit(`ivr:${from}`, 40, 600); } catch { return twiml(`<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`); }
  const stepBase = okKey ? `${base}?key=${encodeURIComponent(key)}&` : `${base}?`;
  const step = req.nextUrl.searchParams.get("step");
  const common = { from, callId: params.CallSid, digits: params.Digits, base: stepBase.replace(/[?&]$/, "") };
  // 다음 단계 주소는 step 과 t 를 붙인다 (key 가 있으면 함께)
  const fix = (x: string) => okKey ? x.replaceAll(`${common.base}?step=`, `${common.base}&step=`) : x;
  if (!step) return twiml(fix(await handleCall(common)));
  return twiml(fix(await handleStep({ ...common, step, token: req.nextUrl.searchParams.get("t") ?? "" })));
}
