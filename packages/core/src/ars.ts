// 대표번호 ARS: AI 상담원이 먼저 받고, 별표를 누르면 버튼 안내로 간다.
// 안내 멘트는 미리 만든 음원(/audio/ars, marketing/ars-audio/make-ars.py)을 재생하고, AI 답과 공지만 음성 서비스의 TTS 로 읽는다.
// 상담원 연결 · 착신 전환은 없어서 운영자의 목소리나 개인 번호가 드러나지 않는다.
import { db, t, eq, and, or, lte, gt, isNull } from "@aude/db";
import { notify } from "./discord";
import { llmReady } from "./llm";
import { startCallAnswer, takeCallAnswer, sendConsultSms } from "./phoneAi";

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
const say = (s: string) => `<Say language="ko-KR" voice="${esc(process.env.PHONE_VOICE ?? "Polly.Seoyeon")}">${esc(s)}</Say>`;
const xml = (inner: string) => `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`;

export type ArsInput = { step: string | null; digit?: string; speech?: string; from: string; callId: string; url: (step: string) => string; audio: (name: string) => string };

export async function arsHandle(c: ArsInput): Promise<string> {
  const play = (...names: string[]) => names.map((n) => `<Play>${esc(c.audio(n))}</Play>`).join("");
  const buttons = (inner: string) => `<Gather input="dtmf" numDigits="1" timeout="7" action="${esc(c.url("menu"))}" method="POST">${inner}</Gather>`;
  const menu = (...lead: string[]) => xml(`${buttons(play(...lead, "menu"))}${play("bye")}<Hangup/>`);
  const info = (inner: string) => xml(`${inner}${buttons(play("back"))}${play("bye")}<Hangup/>`);
  // 말을 듣는다. 조용하면 한 번 더 묻고 끊는다
  const ear = (inner: string) => `<Gather input="speech dtmf" language="ko-KR" numDigits="1" timeout="6" speechTimeout="auto" action="${esc(c.url("heard"))}" method="POST">${inner}</Gather>`;
  const listen = (inner: string) => xml(`${ear(inner)}${ear(play("not-heard"))}${play("bye")}<Hangup/>`);

  if (!c.step) return llmReady() ? listen(play("greeting", "ai-intro")) : menu("greeting");

  if (c.step === "heard") {
    if (c.digit) return c.digit === "*" ? menu() : button(c.digit);
    const said = (c.speech ?? "").trim();
    if (!said) return listen(play("not-heard"));
    startCallAnswer(c.callId, c.from, said);
    return xml(`${play("wait")}<Redirect method="POST">${esc(c.url("answer1"))}</Redirect>`);
  }
  if (c.step.startsWith("answer")) {
    const n = Number(c.step.slice(6)) || 1;
    const a = await takeCallAnswer(c.callId, 5000);
    if (!a && n < 3) return xml(`${play("hold")}<Redirect method="POST">${esc(c.url(`answer${n + 1}`))}</Redirect>`);
    if (!a?.ok) return menu("ai-down");
    return listen(`${say(a.text)}<Pause length="1"/>${play("more")}`);
  }
  if (c.step === "recorded") return xml(`${play("recorded")}<Hangup/>`);
  if (c.step === "menu") return button(c.digit);
  return menu();

  async function button(d?: string): Promise<string> {
    switch (d) {
      case "1": return info(play("service"));
      case "2": return info(play("billing"));
      case "3": {
        const now = new Date();
        const list = await db.select({ message: t.announcements.message }).from(t.announcements)
          .where(and(eq(t.announcements.active, true), lte(t.announcements.startsAt, now), or(isNull(t.announcements.endsAt), gt(t.announcements.endsAt, now)))).limit(3).catch(() => null);
        if (!list) return info(say("지금은 공지를 확인하지 못했어요."));
        return info(list.length ? say(`알려 드릴 공지가 ${list.length}개 있어요. ${list.map((a, i) => `${i + 1}번. ${a.message}`).join(" ")}`) : play("no-notice"));
      }
      case "4": return info(play("sms-control"));
      case "5": return xml(`${play("record")}<Record maxLength="60" finishOnKey="#" playBeep="true" action="${esc(c.url("recorded"))}" method="POST"/>${play("not-recorded")}<Hangup/>`);
      case "7": return llmReady() ? listen(play("ai-intro")) : menu("ai-down");
      case "8": await sendConsultSms(c.from); return info(play("sms-consult"));
      case "9": return menu();
      default: return menu("wrong");
    }
  }
}

/** 남긴 메시지: 관리자 채널로 (녹음 주소와 건 번호 끝 4자리만) */
export async function arsRecorded(from: string, recordingUrl: string, seconds: string) {
  await notify("admin", "ARS 음성 메시지", `끝자리 ${from.replace(/\D/g, "").slice(-4) || "알 수 없음"} · ${seconds}초\n${recordingUrl}`).catch(() => undefined);
}
