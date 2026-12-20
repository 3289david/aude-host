// 문자 보내기 (대표번호 070 에서). 문자 서비스 설정(TWILIO_*)이 없으면 보내지 않는다.
// 관리자 안내 · 개별 문자에 쓴다. 손님 번호는 users.phone_enc 에 암호화해 두고, 보낼 때만 푼다.
import { decrypt, encrypt } from "./security";

const cfg = () => ({ sid: process.env.TWILIO_ACCOUNT_SID, token: process.env.TWILIO_AUTH_TOKEN, from: process.env.TWILIO_SMS_FROM });
export const smsReady = () => { const c = cfg(); return !!(c.sid && c.token && c.from); };

/** 010… 또는 +8210… 를 국제 형식(+8210…)으로. 휴대폰 번호가 아니면 null */
export function intlKr(phone: string): string | null {
  const d = phone.replace(/\D/g, ""), local = d.startsWith("82") ? `0${d.slice(2)}` : d;
  return /^01\d{8,9}$/.test(local) ? `+82${local.slice(1)}` : null;
}
export const sealPhone = (phone: string) => { const p = intlKr(phone); return p ? encrypt(p) : null; };
export const openPhone = (sealed: string | null | undefined) => { if (!sealed) return null; try { return decrypt(sealed); } catch { return null; } };

/** 한 통 보낸다. 실패하면 오류를 던진다 */
export async function sendSms(to: string, body: string): Promise<void> {
  const c = cfg(), num = intlKr(to);
  if (!c.sid || !c.token || !c.from) throw new Error("문자 발송 설정이 아직 없어요.");
  if (!num) throw new Error("휴대폰 번호가 아니에요.");
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${c.sid}/Messages.json`, {
    method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Basic ${Buffer.from(`${c.sid}:${c.token}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: num, From: c.from, Body: body.slice(0, 1000) }),
  });
  if (!r.ok) throw new Error(`문자를 보내지 못했어요 (${r.status}).`);
}
