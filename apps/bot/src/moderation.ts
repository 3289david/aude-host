// 안티스팸, 멘션 가드, AI 메시지/이미지 모더레이션, 모더레이션 감사 로그
import { EmbedBuilder, type Message, type Guild, type GuildAuditLogsEntry, AuditLogEvent, type TextChannel } from "discord.js";
import { aiComplete, aiClassifyImage } from "@aude/core";
import { db, t } from "@aude/db";
import { cfg, isStaff } from "./util";

const recent = new Map<string, { at: number; content: string }[]>();

async function modLog(guild: Guild, entry: { targetId: string; action: string; reason: string; moderatorId?: string | null }) {
  await db.insert(t.modLogs).values({ guildId: guild.id, targetId: entry.targetId, moderatorId: entry.moderatorId ?? null, action: entry.action, reason: entry.reason });
  const ch = await cfg("modLogChannelId");
  if (!ch) return;
  const c = guild.channels.cache.get(ch) as TextChannel | undefined;
  await c?.send({ embeds: [new EmbedBuilder().setColor(0xef4444).setTitle(entry.action).setDescription(`<@${entry.targetId}>\n${entry.reason}`).setFooter({ text: entry.moderatorId ? `by ${entry.moderatorId}` : "자동" }).setTimestamp()] }).catch(() => undefined);
}

async function punish(msg: Message, action: string, reason: string, timeoutMin: number) {
  await msg.delete().catch(() => undefined);
  if (timeoutMin > 0 && msg.member?.moderatable) await msg.member.timeout(timeoutMin * 60_000, reason).catch(() => undefined);
  await modLog(msg.guild!, { targetId: msg.author.id, action, reason });
  await msg.author.send(`[${msg.guild!.name}] 메시지가 삭제되었습니다: ${reason}`).catch(() => undefined);
}

/** true 를 반환하면 메시지가 제재되어 이후 처리를 멈춘다 */
export async function moderate(msg: Message): Promise<boolean> {
  if (!msg.guild || msg.author.bot || (await isStaff(msg.member))) return false;

  // 멘션 가드
  if ((msg.mentions.everyone || /@(everyone|here)/.test(msg.content)) && !msg.member?.permissions.has("MentionEveryone")) {
    await punish(msg, "멘션 가드", "@everyone/@here 사용 권한이 없습니다.", 10);
    return true;
  }
  if (msg.mentions.users.size + msg.mentions.roles.size >= 6) {
    await punish(msg, "멘션 가드", "한 메시지에 너무 많은 멘션", 10);
    return true;
  }

  // 안티스팸: 5초 안에 5개 이상 또는 같은 내용 3회
  const now = Date.now();
  const list = (recent.get(msg.author.id) ?? []).filter((x) => now - x.at < 5000);
  list.push({ at: now, content: msg.content });
  recent.set(msg.author.id, list);
  if (list.length >= 5 || (msg.content && list.filter((x) => x.content === msg.content).length >= 3)) {
    recent.delete(msg.author.id);
    await punish(msg, "안티스팸", "짧은 시간에 반복/대량 메시지", 5);
    return true;
  }

  // AI 모더레이션 (discord_config aiModeration=on)
  if ((await cfg("aiModeration")) !== "on" || !process.env.ANTHROPIC_API_KEY) return false;
  try {
    if (msg.content.length >= 6) {
      const r = await aiComplete("fast", '한국어/영어 디스코드 커뮤니티 메시지 검수. JSON 한 줄만: {"flagged":bool,"severity":0-3,"category":"none|harassment|hate|sexual|scam|spam|self_harm|other","reason":"짧게"}. 단순 욕설 섞인 농담은 severity 1, 심한 혐오/성적/사기 링크는 3.', msg.content.slice(0, 1500), 150);
      const v = JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1)) as { flagged: boolean; severity: number; category: string; reason: string };
      if (v.flagged && v.severity >= 2) { await punish(msg, `AI 모더레이션 (${v.category})`, v.reason, v.severity >= 3 ? 60 : 10); return true; }
    }
    for (const a of msg.attachments.values()) {
      if (!a.contentType?.startsWith("image/") || a.size > 5_000_000) continue;
      const v = await aiClassifyImage(a.url);
      if (v.flagged) { await punish(msg, `AI 이미지 모더레이션 (${v.category})`, v.reason, 60); return true; }
    }
  } catch (e) {
    console.error("[ai-mod]", e);
  }
  return false;
}

export async function onAuditLog(entry: GuildAuditLogsEntry, guild: Guild) {
  const map: Partial<Record<AuditLogEvent, string>> = {
    [AuditLogEvent.MemberBanAdd]: "차단", [AuditLogEvent.MemberBanRemove]: "차단 해제", [AuditLogEvent.MemberKick]: "추방",
    [AuditLogEvent.MemberUpdate]: "멤버 변경(타임아웃 등)", [AuditLogEvent.MessageBulkDelete]: "메시지 대량 삭제", [AuditLogEvent.MemberRoleUpdate]: "역할 변경",
  };
  const label = map[entry.action];
  if (!label || !entry.targetId) return;
  if (entry.executorId === guild.client.user.id) return;
  await modLog(guild, { targetId: entry.targetId, action: label, reason: entry.reason ?? "-", moderatorId: entry.executorId });
}

/** 채널 최근 대화 AI 요약 */
export async function summarize(channel: TextChannel, count: number): Promise<string> {
  const msgs = await channel.messages.fetch({ limit: Math.min(100, Math.max(10, count)) });
  const text = [...msgs.values()].reverse().filter((m) => !m.author.bot && m.content).map((m) => `${m.member?.displayName ?? m.author.username}: ${m.content}`).join("\n").slice(-12000);
  if (!text) return "요약할 메시지가 없습니다.";
  const r = await aiComplete("fast", "디스코드 대화를 한국어로 5줄 이내 글머리표로 요약한다. 결정 사항과 질문을 우선한다. 개인정보는 옮기지 않는다.", text, 600);
  return r.text;
}
