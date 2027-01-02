// 이메일 발송: 우리가 직접 운영하는 메일 서버(deploy/docker-compose.yml 의 mail: Postfix + DKIM 서명)로 보낸다.
// 같은 도커 네트워크 안이라 SMTP_USER 없이 mail:587 로 바로 보낸다. 바깥 SMTP 를 쓰면 SMTP_USER/PASS 를 넣는다.
import nodemailer, { type Transporter } from "nodemailer";
import { env, envOpt, APP_NAME, appUrl, accountsUrl } from "./env";
import { COMPANY, COMPANY_LINE } from "./company";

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

/** 메일 위쪽 그림 (apps/web/public/img/mail, marketing/promo-kit/make-mail.py 로 만든다) */
export const MAIL_ARTS = ["mail", "gift", "welcome", "server", "domain", "team", "shield", "secure", "receipt", "expire", "crash"] as const;
export type MailArt = (typeof MAIL_ARTS)[number];
/** art: 없으면 그림 없이 · footer: 끌 수 있는 알림이면 "notice", 광고면 "ad" */
export type MailLook = { art?: MailArt; footer?: "notice" | "ad" };

export async function sendMail(to: string, subject: string, html: string, opts: { attachments?: MailAttachment[]; replyTo?: string } & MailLook = {}): Promise<void> {
  await getTransport().sendMail({
    from: envOpt("MAIL_FROM", `${APP_NAME} <noreply@audest.kr>`),
    to,
    // 광고 메일은 제목이 (광고)로 시작해야 한다 (정보통신망법 제50조)
    subject: subject.startsWith("(광고)") ? `(광고) [${APP_NAME}]${subject.slice(4)}` : `[${APP_NAME}] ${subject}`,
    html: mailLayout(subject, html, opts),
    text: mailText(html),
    attachments: opts.attachments,
    replyTo: opts.replyTo,
  });
}

/** 글자만 보는 메일 앱: 버튼은 주소를 같이 적고, 표 칸은 띄우고, 줄은 나눈다 */
export function mailText(html: string) {
  return html.replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gis, (_, href: string, label: string) => (label.trim() === href ? href : `${label}: ${href}`))
    .replace(/<(?:table|div|p|ul)\b/gi, "\n$&").replace(/<br\s*\/?>|<\/tr>|<\/div>|<\/p>|<\/li>|<\/table>/gi, "\n").replace(/<\/td>/gi, "  ").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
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

// ───── 모양 ─────
// 메일 앱은 CSS 를 많이 지우므로 표와 인라인 스타일로만 만든다. 그림이 막혀도 글과 버튼은 그대로 보인다.
const FONT = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
const NIGHT = "#0d0a24", INK = "#17132b", TEXT = "#45405a", MUTED = "#8883a0", LINE = "#e7e4f2", SOFT = "#f6f4fc", VIOLET = "#6d4aff";
const siteUrl = (path: string) => `${(process.env.MARKETING_URL || "https://audest.kr").replace(/\/$/, "")}${path}`;
const P = `<p style="margin:0 0 14px">`;

export function mailLayout(title: string, body: string, look: MailLook = {}) {
  const link = (href: string, label: string) => `<a href="${esc(href)}" style="color:${TEXT};text-decoration:none;font-weight:600">${label}</a>`;
  const preview = mailText(body).replace(/\s+/g, " ").slice(0, 110);
  const why = look.footer === "ad" ? `이벤트 소식을 받기로 하셔서 보낸 광고 메일이에요. 받고 싶지 않으면 <a href="${esc(accountsUrl("/account?tab=alerts"))}" style="color:${TEXT}">계정 설정에서 수신 거부</a>할 수 있어요.<br>`
    : look.footer === "notice" ? `이런 알림은 <a href="${esc(accountsUrl("/account?tab=alerts"))}" style="color:${TEXT}">계정 설정</a>에서 끌 수 있어요.<br>` : "";
  const who = look.footer === "ad" ? COMPANY_LINE : `${COMPANY.name} · 대표 ${COMPANY.ceo} · 사업자등록번호 ${COMPANY.bizNo}`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${esc(title)}</title>
<style>:root{color-scheme:light only}@media (max-width:620px){.pad{padding-left:24px!important;padding-right:24px!important}.out{padding:0!important}.card{border-radius:0!important;border:0!important}.h{font-size:23px!important}.btn,.btn a{display:block!important;width:auto!important;text-align:center!important}.btnt{width:100%!important}}</style></head>
<body style="margin:0;padding:0;background:#eeebf8;font-family:${FONT};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#eeebf8">${esc(preview)}${"&#847;&zwnj;&nbsp;".repeat(40)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eeebf8"><tr><td align="center" class="out" style="padding:36px 12px">
<table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;border:1px solid ${LINE}">
<tr><td class="pad" bgcolor="${NIGHT}" style="background:${NIGHT};padding:22px 40px 18px"><a href="${esc(siteUrl("/"))}" style="text-decoration:none;color:#ffffff;font-size:20px;font-weight:800"><img src="${esc(siteUrl("/img/mail/logo.png"))}" width="117" height="24" alt="${APP_NAME}" style="display:block;border:0;color:#ffffff;font-size:20px;font-weight:800"></a></td></tr>
${look.art ? `<tr><td bgcolor="${NIGHT}" style="background:${NIGHT};font-size:0;line-height:0"><img src="${esc(siteUrl(`/img/mail/${look.art}.jpg`))}" width="600" alt="" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ""}
<tr><td class="pad h" style="padding:34px 40px 0;font-size:26px;line-height:1.35;font-weight:800;letter-spacing:-0.02em;color:${INK};word-break:keep-all;overflow-wrap:anywhere">${esc(title)}</td></tr>
<tr><td class="pad" style="padding:16px 40px 38px;font-size:16px;line-height:1.7;color:${TEXT};word-break:keep-all;overflow-wrap:anywhere">${body.replace(/<p>/g, P)}</td></tr>
<tr><td class="pad" bgcolor="${SOFT}" style="background:${SOFT};border-top:1px solid ${LINE};padding:22px 40px 26px;font-size:13px;line-height:1.7;color:${MUTED};word-break:keep-all">${link(appUrl("/servers"), "내 서버")} &nbsp;&nbsp; ${link(appUrl("/support"), "고객지원")} &nbsp;&nbsp; ${link(COMPANY.discord, "디스코드")}
<div style="margin-top:10px;font-size:12px">${why}${esc(who)}</div></td></tr>
</table></td></tr></table></body></html>`;
}

/** 본문 아래 큰 버튼 */
export function button(href: string, label: string) {
  return `<table role="presentation" class="btnt" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px"><tr><td class="btn" bgcolor="${VIOLET}" style="background:${VIOLET};border-radius:12px;border-bottom:4px solid #4a2bd0"><a href="${esc(href)}" style="display:inline-block;padding:14px 30px 12px;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;line-height:1.4">${esc(label)}</a></td></tr></table>`;
}
/** 버튼이 안 눌리는 메일 앱을 위해 주소도 적는다 (로그인 · 인증처럼 꼭 눌러야 하는 메일) */
export function buttonWithLink(href: string, label: string) {
  return `${button(href, label)}<div style="margin-top:22px;font-size:13px;color:${MUTED}">버튼이 안 눌리면 이 주소를 브라우저에 붙여 넣으세요.<br><a href="${esc(href)}" style="color:${VIOLET};word-break:break-all">${esc(href)}</a></div>`;
}
/** 이름과 값을 나란히 적은 표. 값은 부르는 쪽에서 escape 한다 */
export function facts(rows: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:14px 0 18px;background:${SOFT};border-radius:14px">${rows.map(([k, v], i) => { const b = `${i ? `border-top:1px solid ${LINE};` : ""}padding:12px 18px;font-size:15px;line-height:1.5`; return `<tr><td width="42%" valign="top" style="${b};color:${MUTED}">${k}</td><td align="right" valign="top" style="${b};padding-left:0;color:${INK};font-weight:700;overflow-wrap:anywhere">${v}</td></tr>`; }).join("")}</table>`;
}
/** 눈에 띄게 따로 묶는 상자. 내용은 부르는 쪽에서 escape 한다 */
export function callout(html: string) {
  return `<div style="margin:8px 0 18px;padding:16px 18px;background:${SOFT};border-left:4px solid ${VIOLET};border-radius:4px 14px 14px 4px;color:${INK}">${html}</div>`;
}
/** 2월 1일 오후 6:00 (노드 버전에 따라 PM 으로 나오기도 해서 직접 바꾼다) */
export const koTime = (d: Date) => d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }).replace("AM", "오전").replace("PM", "오후");
/** 덧붙이는 작은 글 */
export const small = (html: string) => `<div style="margin-top:16px;font-size:13px;line-height:1.6;color:${MUTED}">${html}</div>`;

export { esc as escapeHtml };
