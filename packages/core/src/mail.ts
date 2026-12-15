// 이메일 발송: 우리가 직접 운영하는 메일 서버(deploy/docker-compose.yml 의 mail: Postfix + DKIM 서명)로 보낸다.
// 같은 도커 네트워크 안이라 SMTP_USER 없이 mail:587 로 바로 보낸다. 바깥 SMTP 를 쓰면 SMTP_USER/PASS 를 넣는다.
import nodemailer, { type Transporter } from "nodemailer";
import { env, envOpt, APP_NAME } from "./env";

let transport: Transporter | null = null;

function getTransport(): Transporter {
  if (transport) return transport;
  const port = Number(envOpt("SMTP_PORT", "587"));
  const user = envOpt("SMTP_USER", "");
  transport = nodemailer.createTransport({
    host: env("SMTP_HOST"),
    port,
    secure: envOpt("SMTP_SECURE", port === 465 ? "true" : "false") === "true",
    ...(user ? { auth: { user, pass: env("SMTP_PASS") } } : {}),
    // 내부 메일 서버는 사설 인증서일 수 있다
    tls: { rejectUnauthorized: envOpt("SMTP_TLS_VERIFY", user ? "true" : "false") === "true" },
    pool: true,
    maxConnections: 3,
  });
  return transport;
}

export type MailAttachment = { filename: string; content: string | Buffer; contentType?: string };

export async function sendMail(to: string, subject: string, html: string, opts: { attachments?: MailAttachment[]; replyTo?: string } = {}): Promise<void> {
  await getTransport().sendMail({
    from: envOpt("MAIL_FROM", `${APP_NAME} <noreply@audest.kr>`),
    to,
    subject: `[${APP_NAME}] ${subject}`,
    html: layout(subject, html),
    // 글자만 보는 메일 앱: 표 칸은 띄우고 줄은 나눈다
    text: html.replace(/<br\s*\/?>|<\/tr>|<\/div>|<\/p>/gi, "\n").replace(/<\/td>/gi, "  ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\n{3,}/g, "\n\n").trim(),
    attachments: opts.attachments,
    replyTo: opts.replyTo,
  });
}

/** 손님 도메인 이름으로 보내기 (DKIM 서명). 본문은 우리 레이아웃 없이 그대로 */
export async function sendAsDomain(m: { from: string; to: string | string[]; cc?: string[]; subject: string; text: string; html?: string; replyTo?: string; inReplyTo?: string; references?: string; headers?: Record<string, string>; attachments?: { filename: string; contentType: string; content: Buffer }[]; dkim: { domainName: string; keySelector: string; privateKey: string } }): Promise<string> {
  const r = await getTransport().sendMail({ ...m, disableFileAccess: true, disableUrlAccess: true });
  return String((r as { messageId?: string }).messageId ?? "");
}

/** 메일 서버에 연결되는지 (관리자 화면의 테스트) */
export async function verifyMail(): Promise<void> {
  await getTransport().verify();
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f5f1;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:100%;background:#fff;border:1px solid #dcd9d0;padding:32px">
<tr><td style="font-size:15px;font-weight:600;color:#1c1c1a">${APP_NAME}</td></tr>
<tr><td style="padding-top:20px;font-size:18px;font-weight:600;color:#1c1c1a">${esc(title)}</td></tr>
<tr><td style="padding-top:12px;font-size:14px;line-height:1.7;color:#3a3a36">${body}</td></tr>
</table></td></tr></table></body></html>`;
}

export function button(href: string, label: string) {
  return `<a href="${esc(href)}" style="display:inline-block;margin-top:16px;padding:11px 20px;background:#1c1c1a;color:#fff;text-decoration:none;font-weight:600;font-size:14px">${esc(label)}</a>`;
}

export { esc as escapeHtml };
