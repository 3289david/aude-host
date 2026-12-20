// 텔레그램으로 서버 관리: Audest 봇과 1:1 대화에서 문자와 똑같이 명령을 보낸다.
// - 연결: 대시보드에서 "텔레그램 연결" → t.me/<봇>?start=<코드> 를 열면 그 대화(chat_id)가 계정에 묶인다 (10분 안에, 한 번만)
// - 웹훅: X-Telegram-Bot-Api-Secret-Token 으로 진짜 텔레그램인지 확인한다
// - 바꾸는 명령은 "예 · 아니오" 버튼으로 확인한다. chat_id 는 속일 수 없어서 버튼만으로 충분하다
import { randomBytes } from "node:crypto";
import { db, t, eq, and, gt, isNull } from "@aude/db";
import type { PhonePerms } from "@aude/db/schema";
import { sha256, safeEqual } from "./security";
import { remoteCommand, channelOff, helpText, MAX_LINES, type RemoteReply } from "./phoneIvr";
import { logActivity } from "./activity";
import { apiUrl } from "./env";

const TOKEN = () => process.env.TELEGRAM_MANAGE_TOKEN ?? "";
export const telegramReady = () => !!TOKEN() && !!process.env.TELEGRAM_MANAGE_SECRET;
const LINK_MS = 10 * 60_000;
const linkHash = (code: string) => sha256(`tglink:${code}`);

async function tg<T = unknown>(method: string, params: Record<string, unknown>): Promise<T> {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params), signal: AbortSignal.timeout(10_000) });
  const d = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
  if (!d.ok) throw new Error(`텔레그램 ${method} 실패: ${d.description ?? r.status}`);
  return d.result as T;
}

let me: { username: string; at: number } | null = null;
export async function botUsername() {
  if (!telegramReady()) return null;
  if (me && Date.now() - me.at < 3600_000) return me.username;
  const r = await tg<{ username: string }>("getMe", {}).catch(() => null);
  if (r) me = { username: r.username, at: Date.now() };
  return r?.username ?? null;
}

/** 웹훅 등록 · 명령어 목록 (배포할 때 한 번) */
export async function setupTelegramWebhook() {
  if (!telegramReady()) throw new Error("TELEGRAM_MANAGE_TOKEN 과 TELEGRAM_MANAGE_SECRET 을 넣어 주세요.");
  await tg("setWebhook", { url: apiUrl("/telegram/manage"), secret_token: process.env.TELEGRAM_MANAGE_SECRET, allowed_updates: ["message", "callback_query"], drop_pending_updates: true });
  await tg("setMyCommands", { commands: [
    { command: "list", description: "내 서버 목록" }, { command: "status", description: "서버 상태" }, { command: "on", description: "서버 켜기" },
    { command: "off", description: "서버 끄기" }, { command: "restart", description: "서버 다시 시작" }, { command: "logs", description: "최근 로그" },
    { command: "help", description: "도움말" },
  ] });
  return { url: apiUrl("/telegram/manage"), bot: await botUsername() };
}

/** 대시보드: 연결 링크 만들기 */
export async function startTelegramLink(userId: string, input: { label?: string; perms?: Partial<PhonePerms>; confirm?: boolean } = {}) {
  const bot = await botUsername();
  if (!bot) throw new Error("텔레그램 관리는 아직 준비 중이에요.");
  await db.delete(t.phoneLines).where(and(eq(t.phoneLines.userId, userId), eq(t.phoneLines.channel, "telegram"), isNull(t.phoneLines.verifiedAt)));
  const have = await db.select({ id: t.phoneLines.id }).from(t.phoneLines).where(eq(t.phoneLines.userId, userId));
  if (have.length >= MAX_LINES * 2) throw new Error("연결은 10개까지 만들 수 있어요.");
  const code = randomBytes(12).toString("base64url");
  const [row] = await db.insert(t.phoneLines).values({
    userId, channel: "telegram", label: input.label?.trim().slice(0, 30) || "텔레그램",
    perms: { view: true, power: input.perms?.power ?? true, console: !!input.perms?.console, backup: !!input.perms?.backup }, confirm: input.confirm !== false,
    verifyHash: linkHash(code), verifyUntil: new Date(Date.now() + LINK_MS),
  }).returning({ id: t.phoneLines.id, until: t.phoneLines.verifyUntil });
  return { id: row!.id, url: `https://t.me/${bot}?start=${code}`, until: row!.until };
}

type Msg = { message_id: number; chat: { id: number; type: string }; from?: { id: number; username?: string; first_name?: string }; text?: string };
type Update = { update_id: number; message?: Msg; callback_query?: { id: string; from: { id: number }; message?: Msg; data?: string } };

const KB = { inline_keyboard: [[{ text: "예", callback_data: "yn:yes" }, { text: "아니오", callback_data: "yn:no" }]] };
const send = (chatId: number, r: RemoteReply | string) => {
  const x = typeof r === "string" ? { text: r } : r;
  return tg("sendMessage", { chat_id: chatId, text: x.text.slice(0, 4000), ...(x.ask ? { reply_markup: KB } : {}) }).catch((e) => console.error("[tg-manage]", e));
};

/** 영어 짧은 명령 → 우리 명령 낱말 */
const SLASH: Record<string, string> = { list: "목록", status: "상태", on: "켜기", off: "끄기", restart: "재시작", logs: "로그", help: "도움말", cmd: "명령", backup: "백업", addr: "주소", lock: "잠금" };

export async function handleTelegramUpdate(u: Update) {
  if (u.callback_query) {
    const q = u.callback_query, chat = q.message?.chat;
    await tg("answerCallbackQuery", { callback_query_id: q.id }).catch(() => undefined);
    if (!chat || chat.type !== "private" || !q.data?.startsWith("yn:")) return;
    const line = await db.query.phoneLines.findFirst({ where: and(eq(t.phoneLines.channel, "telegram"), eq(t.phoneLines.chatId, String(chat.id))) });
    if (!line?.verifiedAt) return;
    if (q.message) await tg("editMessageReplyMarkup", { chat_id: chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => undefined);
    const off = await channelOff(line.userId, "telegram");
    return send(chat.id, off ?? await remoteCommand(line, q.data === "yn:yes" ? "예" : "아니오", { messageId: `tg:${q.id}` }));
  }
  const m = u.message;
  if (!m?.text) return;
  if (m.chat.type !== "private") return send(m.chat.id, "Audest: 서버 관리는 봇과 1:1 대화에서만 할 수 있어요.");
  const chatId = String(m.chat.id);
  let text = m.text.trim();
  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?$/.exec(text);
  if (start?.[1]) return send(m.chat.id, await bind(chatId, start[1], m.from?.username));
  const line = await db.query.phoneLines.findFirst({ where: and(eq(t.phoneLines.channel, "telegram"), eq(t.phoneLines.chatId, chatId)) });
  if (!line?.verifiedAt) return send(m.chat.id, "Audest: 아직 연결하지 않은 대화예요. 대시보드의 원격 관리에서 '텔레그램 연결' 을 눌러 주세요.");
  const off = await channelOff(line.userId, "telegram");
  if (off) return send(m.chat.id, `Audest: ${off}`);
  if (start) return send(m.chat.id, helpText(line.perms));
  const slash = /^\/(\w+)(?:@\w+)?\s*(.*)$/.exec(text);
  if (slash) text = `${SLASH[slash[1]!.toLowerCase()] ?? slash[1]} ${slash[2]}`.trim();
  return send(m.chat.id, await remoteCommand(line, text, { messageId: `tg:${m.message_id}` }));
}

async function bind(chatId: string, code: string, username?: string) {
  const l = await db.query.phoneLines.findFirst({ where: and(eq(t.phoneLines.channel, "telegram"), eq(t.phoneLines.verifyHash, linkHash(code)), gt(t.phoneLines.verifyUntil, new Date())) });
  if (!l || l.verifiedAt) return "Audest: 연결 링크가 맞지 않거나 시간이 지났어요. 대시보드에서 다시 눌러 주세요.";
  const taken = await db.query.phoneLines.findFirst({ where: and(eq(t.phoneLines.channel, "telegram"), eq(t.phoneLines.chatId, chatId)) });
  if (taken && taken.userId !== l.userId) return "Audest: 이 텔레그램은 다른 계정에 연결되어 있어요. 그 계정에서 먼저 끊어 주세요.";
  if (taken) await db.delete(t.phoneLines).where(eq(t.phoneLines.id, taken.id));
  const label = l.label === "텔레그램" && username ? `텔레그램 @${username}`.slice(0, 30) : l.label;
  await db.update(t.phoneLines).set({ chatId, label, verifiedAt: new Date(), verifyHash: null, verifyUntil: null }).where(eq(t.phoneLines.id, l.id));
  await logActivity({ userId: l.userId, action: "phone.line.add", meta: { line: label, via: "telegram" } });
  return `Audest: 연결했어요.\n'목록' 을 보내면 서버를 알려 드리고, '도움말' 을 보내면 쓸 수 있는 명령을 알려 드려요.`;
}

/** 웹훅 요청이 진짜 텔레그램에서 온 것인지 */
export const telegramSecretOk = (header: string | null) => !!process.env.TELEGRAM_MANAGE_SECRET && !!header && safeEqual(header, process.env.TELEGRAM_MANAGE_SECRET);
