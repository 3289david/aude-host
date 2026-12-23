// 디스코드 AI: 대시보드 AI 와 같은 AI(웹 /api/assistant/bot)를 불러서 결제 · 서버 · 도메인 · 설정을 다 한다.
// /ai 명령 · 봇에게 DM · 봇 멘션(답은 DM 으로). 바꾸는 일은 "예, 할게요" 버튼을 눌러야 하고, 다음에 할 말은 버튼으로.
import { randomBytes } from "node:crypto";
import { ButtonStyle, ActionRowBuilder, MessageFlags, type ChatInputCommandInteraction, type ButtonInteraction, type Message, type MessageActionRowComponentBuilder } from "discord.js";
import { appUrl } from "@aude/core/env";
import { botSecret } from "@aude/core/discord";
import { card, note, eph, btn, linkBtn, type V2 } from "./util";

type Msg = { role: "user" | "assistant"; content: string };
type Pending = { tool: string; args: Record<string, unknown>; summary: string };
type Turn = { reply: string; pending?: Pending; next?: string[]; link?: boolean };

/** 사람마다 최근 대화 (1시간 지나면 잊는다) */
const chats = new Map<string, { at: number; msgs: Msg[] }>();
/** 버튼 뒤에 숨긴 값 (10분) */
const held = new Map<string, { at: number; discordId: string; pending?: Pending; say?: string }>();
const hold = (v: { discordId: string; pending?: Pending; say?: string }) => {
  const id = randomBytes(6).toString("hex");
  held.set(id, { at: Date.now(), ...v });
  for (const [k, x] of held) if (Date.now() - x.at > 600_000) held.delete(k);
  return id;
};
function history(discordId: string) {
  const c = chats.get(discordId);
  if (!c || Date.now() - c.at > 3600_000) { const n = { at: Date.now(), msgs: [] as Msg[] }; chats.set(discordId, n); return n; }
  c.at = Date.now(); return c;
}

async function call(discordId: string, b: { messages?: Msg[]; confirm?: Pending }): Promise<Turn> {
  const secret = botSecret();
  if (!secret) return { reply: "지금은 AI 를 쓸 수 없어요." };
  const r = await fetch(appUrl("/api/assistant/bot"), {
    method: "POST", headers: { "Content-Type": "application/json", "x-aude-bot": secret },
    body: JSON.stringify({ discordId, ...b }), signal: AbortSignal.timeout(90_000),
  }).catch(() => null);
  if (!r) return { reply: "AI 에 닿지 못했어요. 잠시 뒤 다시 말해 주세요." };
  const j = (await r.json().catch(() => ({}))) as Turn & { error?: string };
  return r.ok ? j : { reply: j.error ?? "답하지 못했어요." };
}

/** 답 속 상대 주소 링크([글](/servers/…))를 디스코드에서 열리게 바꾼다 */
const absolute = (s: string) => s.replace(/\]\((\/[^)\s]*)\)/g, (_, p: string) => `](${appUrl(p)})`);

function render(discordId: string, t: Turn): V2 {
  if (t.link) return card({ title: "먼저 연동해 주세요", body: "웹 계정과 디스코드를 이으면 여기서 결제 · 서버 · 도메인을 다 할 수 있어요.", buttons: [linkBtn("연동하기", "/api/auth/discord?next=/account")], tone: "warn" });
  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];
  if (t.pending) {
    const id = hold({ discordId, pending: t.pending });
    rows.push(new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(btn(`as:yes:${id}`, "예, 할게요", ButtonStyle.Success), btn(`as:no:${id}`, "아니오")));
  }
  const next = !t.pending ? (t.next ?? []).slice(0, 3) : [];
  return card({
    title: t.pending ? "이렇게 할까요?" : "Audest AI",
    body: [absolute(t.reply).slice(0, 3200), t.pending ? `\n**${t.pending.summary}**` : ""].join(""),
    tone: t.pending ? "warn" : "brand",
    rows: rows.length ? rows : undefined,
    buttons: next.length ? next.map((s) => btn(`as:say:${hold({ discordId, say: s })}`, s.slice(0, 40))) : undefined,
  });
}

async function turn(discordId: string, text: string): Promise<V2> {
  const h = history(discordId);
  h.msgs.push({ role: "user", content: text.slice(0, 2000) });
  const t = await call(discordId, { messages: h.msgs.slice(-16) });
  h.msgs.push({ role: "assistant", content: t.pending ? `${t.reply}\n(확인 기다림: ${t.pending.summary})` : t.reply });
  if (h.msgs.length > 30) h.msgs.splice(0, h.msgs.length - 30);
  return render(discordId, t);
}

/** /ai 할말 */
export async function aiCommand(i: ChatInputCommandInteraction) {
  await i.deferReply(eph({ flags: 0 }));
  await i.editReply(await turn(i.user.id, i.options.getString("할말", true)));
}

/** 봇에게 온 DM, 또는 디스코드 서버에서 봇을 멘션한 글 (답은 DM 으로: 계정 정보가 남에게 보이지 않게) */
export async function onAiMessage(m: Message): Promise<boolean> {
  if (m.author.bot || !m.content.trim()) return false;
  const dm = !m.guild, mention = !!m.guild && m.mentions.users.has(m.client.user.id);
  if (!dm && !mention) return false;
  const text = m.content.replace(new RegExp(`<@!?${m.client.user.id}>`, "g"), "").trim();
  if (!text) return false;
  if (dm && "sendTyping" in m.channel) await m.channel.sendTyping().catch(() => undefined);
  const out = await turn(m.author.id, text);
  if (dm) await m.reply({ ...out, allowedMentions: { repliedUser: false } }).catch(() => undefined);
  else {
    const sent = await m.author.send(out).then(() => true).catch(() => false);
    await (sent ? m.react("📬") : m.reply(note("DM 을 열어 두면 거기로 답해 드려요. 아니면 `/ai` 를 써 주세요.", "warn"))).catch(() => undefined);
  }
  return true;
}

/** 버튼: 예 · 아니오 · 다음에 할 말 */
export async function onAiButton(i: ButtonInteraction, a: string, id: string) {
  const h = held.get(id);
  if (!h) return i.reply(eph(note("시간이 지났어요. 다시 말해 주세요.", "warn")));
  if (h.discordId !== i.user.id) return i.reply(eph(note("내 대화가 아니에요.", "bad")));
  held.delete(id);
  if (a === "no") { history(i.user.id).msgs.push({ role: "assistant", content: "(사용자가 취소함)" }); return i.update(note("취소했어요.")); }
  await i.deferUpdate();
  if (a === "yes" && h.pending) {
    const t = await call(i.user.id, { confirm: h.pending });
    history(i.user.id).msgs.push({ role: "assistant", content: t.reply });
    return i.editReply(render(i.user.id, t));
  }
  if (a === "say" && h.say) {
    await i.editReply(note(`> ${h.say}`));
    const out = await turn(i.user.id, h.say);
    return i.followUp(i.message.flags.has(MessageFlags.Ephemeral) ? eph(out) : out).catch(() => undefined);
  }
}
