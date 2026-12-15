import type { NextRequest } from "next/server";
import { arsHandle, arsRecorded } from "@aude/core/ars";
import { verifyTwilio } from "@aude/core/phoneIvr";
import { appUrl, apiUrl } from "@aude/core/env";
import { safeEqual } from "@aude/core/security";
import { rateLimit } from "@/lib/http";

/**
 * 대표번호 ARS 웹훅 (TwiML). AI 상담원이 먼저 받고 사람은 받지 않는다 (착신 전환 · 상담원 연결 없음).
 *  - 전화가 오면: POST https://api.audest.kr/phone/voice?key=<PHONE_WEBHOOK_KEY>
 *  - Twilio 는 ?key= 대신 X-Twilio-Signature 로 확인
 */
const twiml = (x: string) => new Response(x, { headers: { "content-type": "text/xml; charset=utf-8" } });

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const params: Record<string, string> = {};
  form?.forEach((v, k) => { if (typeof v === "string") params[k] = v; });
  const base = apiUrl("/phone/voice");
  const key = req.nextUrl.searchParams.get("key") ?? "";
  const okTwilio = verifyTwilio(`${base}${req.nextUrl.search}`, params, req.headers.get("x-twilio-signature") ?? "");
  const okKey = !!process.env.PHONE_WEBHOOK_KEY && safeEqual(key, process.env.PHONE_WEBHOOK_KEY);
  if (!okTwilio && !okKey) return new Response("forbidden", { status: 403 });
  const from = params.From ?? params.Caller ?? "";
  try { await rateLimit(`ars:${from || "unknown"}`, 60, 600); } catch { return twiml(`<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`); }
  const step = req.nextUrl.searchParams.get("step");
  // 실시간 통화를 켰으면(PHONE_STREAM_URL=wss://api.audest.kr/phone/stream) 첫 요청에서 WebSocket 으로 넘긴다
  if (!step && process.env.PHONE_STREAM_URL && process.env.PHONE_WEBHOOK_KEY) {
    const x = (s: string) => s.replace(/[<>&"']/g, "");
    return twiml(`<?xml version="1.0" encoding="UTF-8"?><Response><Connect><Stream url="${x(process.env.PHONE_STREAM_URL)}/${x(process.env.PHONE_WEBHOOK_KEY)}"><Parameter name="from" value="${x(from)}"/></Stream></Connect></Response>`);
  }
  const url = (s: string) => `${base}?${okKey ? `key=${encodeURIComponent(key)}&` : ""}step=${s}`;
  if (step === "recorded" && params.RecordingUrl) await arsRecorded(from, params.RecordingUrl, params.RecordingDuration ?? "?");
  return twiml(await arsHandle({ step, digit: params.Digits, speech: params.SpeechResult, from, callId: params.CallSid ?? from, url, audio: (n) => appUrl(`/audio/ars/${n}.mp3`) }));
}
