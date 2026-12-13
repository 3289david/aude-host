import type { NextRequest } from "next/server";
import { handleSms, verifyTwilio } from "@aude/core/phoneIvr";
import { appUrl } from "@aude/core/env";
import { safeEqual } from "@aude/core/security";
import { rateLimit } from "@/lib/http";

/**
 * 대표번호(070)로 온 문자 웹훅 (Twilio 호환). 답장은 TwiML <Message> 로.
 *  - Twilio: X-Twilio-Signature 확인 (TWILIO_AUTH_TOKEN)
 *  - 그 밖의 문자 서비스: 주소 끝에 ?key=<PHONE_WEBHOOK_KEY>
 */
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const params: Record<string, string> = {};
  form?.forEach((v, k) => { if (typeof v === "string") params[k] = v; });
  const key = req.nextUrl.searchParams.get("key") ?? "";
  const okTwilio = verifyTwilio(`${appUrl("/api/phone/sms")}${req.nextUrl.search}`, params, req.headers.get("x-twilio-signature") ?? "");
  const okKey = !!process.env.PHONE_WEBHOOK_KEY && safeEqual(key, process.env.PHONE_WEBHOOK_KEY);
  if (!okTwilio && !okKey) return new Response("forbidden", { status: 403 });
  const from = params.From ?? "";
  const empty = new Response(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`, { headers: { "content-type": "text/xml; charset=utf-8" } });
  try { await rateLimit(`sms:${from}`, 30, 600); } catch { return empty; }
  const x = await handleSms(from, (params.Body ?? "").slice(0, 200), params.MessageSid);
  return new Response(x, { headers: { "content-type": "text/xml; charset=utf-8" } });
}
