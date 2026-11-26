// 자체 SMTP 서버로 이메일 발송 (nodemailer)
import nodemailer, { type Transporter } from "nodemailer";
import { env, envOpt, APP_NAME } from "./env";

let transport: Transporter | null = null;

function getTransport(): Transporter {
  if (transport) return transport;
  const port = Number(envOpt("SMTP_PORT", "587"));
  transport = nodemailer.createTransport({
    host: env("SMTP_HOST"),
    port,
    secure: envOpt("SMTP_SECURE", port === 465 ? "true" : "false") === "true",
    auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") },
  });
  return transport;
}

export async function sendMail(to: string, subject: string, html: string): Promise<void> {
  await getTransport().sendMail({
    from: envOpt("MAIL_FROM", `${APP_NAME} <noreply@aude.host>`),
    to,
    subject: `[${APP_NAME}] ${subject}`,
    html: layout(subject, html),
    text: html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").trim(),
  });
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function layout(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f5f1;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #dcd9d0;padding:32px">
<tr><td style="font-size:15px;font-weight:600;color:#1c1c1a">${APP_NAME}</td></tr>
<tr><td style="padding-top:20px;font-size:18px;font-weight:600;color:#1c1c1a">${esc(title)}</td></tr>
<tr><td style="padding-top:12px;font-size:14px;line-height:1.7;color:#3a3a36">${body}</td></tr>
</table></td></tr></table></body></html>`;
}

export function button(href: string, label: string) {
  return `<a href="${esc(href)}" style="display:inline-block;margin-top:16px;padding:11px 20px;background:#1c1c1a;color:#fff;text-decoration:none;font-weight:600;font-size:14px">${esc(label)}</a>`;
}

export { esc as escapeHtml };
