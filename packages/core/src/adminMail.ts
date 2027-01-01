// 회사 주소(support@audest.kr 등)로 온 메일을 관리자 화면에서 받고 답장한다.
// 받는 길은 손님 메일함과 같다: MX → 메일 라우팅 → 메일 Worker → POST /mail/inbound → mailbox.receiveMail.
// 받는 사람 도메인이 회사 도메인(SITE_MAIL_DOMAINS, 없으면 사이트 주소의 도메인)이면 손님 도메인 대신 여기로 온다.
import PostalMime from "postal-mime";
import { db, t, eq, and, desc, ilike, or, count, inArray } from "@aude/db";
import { sendMail, escapeHtml as esc } from "./mail";

export type AdminFolder = "inbox" | "archive" | "spam";
const apex = () => { try { const h = new URL(process.env.MARKETING_URL ?? "").hostname; return h.includes(".") ? h.replace(/^www\./, "") : "audest.kr"; } catch { return "audest.kr"; } };
export const siteMailDomains = () => [...new Set((process.env.SITE_MAIL_DOMAINS ?? apex()).split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))];
export const isSiteMail = (rcpt: string) => siteMailDomains().includes(rcpt.trim().toLowerCase().split("@")[1] ?? "");

const spammy = (headers: { key: string; value: string }[]) => headers.some((h) => (h.key === "x-spam-flag" && /yes/i.test(h.value)) || (h.key === "authentication-results" && /spf=fail|dmarc=fail/i.test(h.value)));
const plain = (html: string) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/** 받기. 첨부 파일은 저장하지 않는다 (본문만) */
export async function receiveSiteMail(raw: Buffer, rcpt: string, envFrom: string): Promise<"ok"> {
  const p = await PostalMime.parse(raw, { maxNestingDepth: 50 }), mid = p.messageId?.slice(0, 500) ?? null;
  const from = (p.from?.address || envFrom).toLowerCase().slice(0, 320);
  const user = await db.query.users.findFirst({ where: eq(t.users.email, from), columns: { id: true } });
  const files = p.attachments.length ? `\n\n(첨부 ${p.attachments.length}개는 저장하지 않았어요: ${p.attachments.map((a) => a.filename ?? "파일").slice(0, 10).join(", ")})` : "";
  await db.insert(t.adminMails).values({
    folder: spammy(p.headers) ? "spam" : "inbox", fromAddr: from, fromName: p.from?.name?.slice(0, 200) || null, toAddr: rcpt.toLowerCase().slice(0, 320),
    subject: (p.subject ?? "(제목 없음)").slice(0, 300), text: ((p.text ?? plain(p.html ?? "")) + files).slice(0, 200_000), messageId: mid, userId: user?.id ?? null,
  }).onConflictDoNothing();
  return "ok";
}

export async function listSiteMail(folder: AdminFolder, q?: string) {
  const where = and(eq(t.adminMails.folder, folder), q ? or(ilike(t.adminMails.fromAddr, `%${q}%`), ilike(t.adminMails.subject, `%${q}%`)) : undefined);
  const rows = await db.select({ id: t.adminMails.id, fromAddr: t.adminMails.fromAddr, fromName: t.adminMails.fromName, toAddr: t.adminMails.toAddr, subject: t.adminMails.subject, read: t.adminMails.read, repliedAt: t.adminMails.repliedAt, userId: t.adminMails.userId, createdAt: t.adminMails.createdAt })
    .from(t.adminMails).where(where).orderBy(desc(t.adminMails.createdAt)).limit(200);
  return rows;
}
export async function unreadSiteMail() { const [r] = await db.select({ n: count() }).from(t.adminMails).where(and(eq(t.adminMails.folder, "inbox"), eq(t.adminMails.read, false))); return r?.n ?? 0; }

export async function readSiteMail(id: string) {
  const [m] = await db.update(t.adminMails).set({ read: true }).where(eq(t.adminMails.id, id)).returning();
  if (!m) throw new Error("찾을 수 없어요.");
  return m;
}
export async function moveSiteMail(ids: string[], p: { folder?: AdminFolder; read?: boolean; erase?: boolean }) {
  if (!ids.length) return;
  if (p.erase) { await db.delete(t.adminMails).where(inArray(t.adminMails.id, ids)); return; }
  await db.update(t.adminMails).set({ ...(p.folder ? { folder: p.folder } : {}), ...(p.read !== undefined ? { read: p.read } : {}) }).where(inArray(t.adminMails.id, ids));
}
/** 답장: 회사 메일 주소로, 원래 받은 주소를 회신 주소로 */
export async function replySiteMail(id: string, text: string) {
  const m = await db.query.adminMails.findFirst({ where: eq(t.adminMails.id, id) });
  if (!m) throw new Error("찾을 수 없어요.");
  if (!text.trim()) throw new Error("답장 내용을 적어 주세요.");
  const quote = m.text.split("\n").slice(0, 40).map((l) => `&gt; ${esc(l)}`).join("<br>");
  await sendMail(m.fromAddr, m.subject.startsWith("Re:") ? m.subject : `Re: ${m.subject}`, `${esc(text.trim()).replace(/\n/g, "<br>")}<div style="margin-top:24px;padding-left:14px;border-left:3px solid #e7e4f2;font-size:13px;color:#8883a0">${quote}</div>`, { replyTo: m.toAddr });
  await db.update(t.adminMails).set({ repliedAt: new Date(), read: true }).where(eq(t.adminMails.id, id));
}
