// Audest 디스코드 봇 (모든 메시지는 Components V2)
import { Client, GatewayIntentBits, Partials, Events, REST, Routes, type TextChannel } from "discord.js";
import { db, t, eq } from "@aude/db";
import { env } from "@aude/core";
import { GLOBAL_COMMANDS, HOME_COMMANDS, handleCommand, autocomplete, power, openPanel, refreshStatus } from "./commands";
import { askCommand, runCommand, showLogs, makeBackup, findProblem } from "./manage";
import { isHome, refreshGuildPanels, keepChats, syncAllOps, chatToGame } from "./guilds";
import { moderate, onAuditLog } from "./moderation";
import { openTicket, ticketAction } from "./tickets";
import { onTempVoice, smartRename } from "./voice";
import { nodePanel, statsPanel, linktreePanel, rulesPanel, crashWatch } from "./panels";
import { linkedUser, cfg, card, note, eph, linkBtn, voxel } from "./util";
import { onAskChannel, onAnnounceModal, guidePanel } from "./helpdesk";
import { onAiMessage, onAiButton } from "./assist";
import { onCustomerButton, onCustomerModal, triageTicketChannel } from "./customer";
import { onChatScore, cacheInvites, onJoinInvite, onCommunityButton, onShowcaseModal, syncCustomerRoles, endGiveaways } from "./community";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessageReactions, GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildPresences, GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Message, Partials.Reaction, Partials.User, Partials.Channel],
});

const safe = (name: string, fn: () => Promise<unknown>) => fn().catch((e) => console.error(`[${name}]`, e));
const loop = (name: string, ms: number, fn: () => Promise<unknown>) => { setTimeout(() => void safe(name, fn), 5000); setInterval(() => void safe(name, fn), ms); };

client.once(Events.ClientReady, async (c) => {
  console.log(`[bot] ${c.user.tag} 로그인`);
  const rest = new REST().setToken(env("DISCORD_BOT_TOKEN"));
  // 누구나 쓰는 명령은 모든 디스코드에 (초대한 서버에서도), 운영 명령은 Audest 디스코드에만
  await rest.put(Routes.applicationCommands(c.user.id), { body: GLOBAL_COMMANDS.map((x) => x.toJSON()) });
  await rest.put(Routes.applicationGuildCommands(c.user.id, env("DISCORD_GUILD_ID")), { body: HOME_COMMANDS.map((x) => x.toJSON()) });
  for (const g of c.guilds.cache.values()) await g.members.fetch().catch(() => undefined);
  loop("nodePanel", 60_000, () => nodePanel(c));
  loop("statsPanel", 5 * 60_000, () => statsPanel(c));
  loop("linktree", 10 * 60_000, () => linktreePanel(c));
  loop("rules", 10 * 60_000, () => rulesPanel(c));
  loop("guide", 10 * 60_000, () => guidePanel(c));
  loop("customerRoles", 10 * 60_000, () => syncCustomerRoles(c));
  loop("giveaways", 60_000, () => endGiveaways(c));
  for (const g of c.guilds.cache.values()) if (isHome(g)) await cacheInvites(g);
  loop("crashWatch", 30_000, () => crashWatch(c));
  loop("smartRename", 5 * 60_000, () => smartRename(c));
  // 초대한 디스코드들: 상태 패널 · 채팅 연동 · OP 역할
  loop("guildPanels", 60_000, () => refreshGuildPanels(c));
  loop("chatBridge", 60_000, () => keepChats(c));
  loop("opSync", 5 * 60_000, () => syncAllOps(c));
});

// 새로 들어온 사람 환영 (welcomeChannelId 가 정해져 있을 때)
client.on(Events.InviteCreate, (x) => { if (x.guild && isHome(x.guild as never)) void safe("invites", () => cacheInvites(x.guild as never)); });
client.on(Events.InviteDelete, (x) => { if (x.guild && isHome(x.guild as never)) void safe("invites", () => cacheInvites(x.guild as never)); });
client.on(Events.GuildMemberAdd, (m) => void safe("welcome", async () => {
  if (!isHome(m.guild)) return;
  void safe("inviteReward", () => onJoinInvite(m));
  const chId = await cfg("welcomeChannelId");
  if (!chId || m.user.bot) return;
  const ch = (await m.guild.channels.fetch(chId).catch(() => null)) as TextChannel | null;
  const linked = await linkedUser(m.id);
  await ch?.send(card({
    title: `${m.displayName} 님, 반가워요!`,
    body: linked
      ? `웹 계정 **${linked.name}** 과 이미 연결돼 있어요.\n\`/서버목록\` 으로 내 서버를 바로 볼 수 있어요.`
      : "마크 · 봇 · DB 서버를 몇 초 만에 만들 수 있어요.\n계정을 연동하면 여기서 서버를 켜고 끌 수 있어요.",
    thumb: m.user.displayAvatarURL({ size: 128 }),
    gallery: linked ? undefined : [voxel("minecraft")],
    buttons: linked
      ? [linkBtn("대시보드", "/dashboard")]
      : [linkBtn("무료로 시작", "/order?mode=free"), linkBtn("계정 연동", "/api/auth/discord?next=/account")],
    footer: `${m.guild.memberCount.toLocaleString()}번째 멤버`,
  })).catch(() => undefined);
}));

client.on(Events.MessageCreate, (m) => void safe("message", async () => {
  // 봇에게 DM 하거나 멘션하면 AI 가 다 해 준다 (결제 · 서버 · 도메인 · 설정)
  if (await onAiMessage(m)) return;
  // 검수는 Audest 디스코드에서만. 초대한 디스코드는 채팅 연동만
  if (isHome(m.guild) && (await moderate(m))) return;
  // 질문 채널에 쓴 글은 AI 가 바로 답한다
  if (isHome(m.guild) && (await onAskChannel(m))) return;
  if (isHome(m.guild) && !m.author.bot) {
    void safe("chatScore", () => onChatScore(m));
    // 문의 채널의 첫 고객 글로 분류 · 담당자 정하기
    if ((m.channel as TextChannel).name?.startsWith("문의-")) {
      const tk = await db.query.supportTickets.findFirst({ where: eq(t.supportTickets.discordChannelId, m.channelId) });
      if (tk && !tk.category && (await linkedUser(m.author.id))?.id === tk.userId) void safe("triage", () => triageTicketChannel(m.channel as TextChannel, tk.id, m.content, m.guild!));
    }
  }
  await chatToGame(m);
}));
// 역할이 바뀌면 그 디스코드에 이어진 서버의 OP 를 다시 맞춘다
client.on(Events.GuildMemberUpdate, (o, n) => {
  if (o.roles.cache.size !== n.roles.cache.size || !o.roles.cache.every((r) => n.roles.cache.has(r.id))) void safe("opSync", () => syncAllOps(n.client, n.guild.id));
});
client.on(Events.VoiceStateUpdate, (o, n) => { if (isHome(n.guild)) void safe("tempVoice", () => onTempVoice(o, n)); });
client.on(Events.GuildAuditLogEntryCreate, (e, g) => { if (isHome(g)) void safe("audit", () => onAuditLog(e, g)); });

client.on(Events.InteractionCreate, (i) => void safe("interaction", async () => {
  if (i.isAutocomplete()) return autocomplete(i);
  if (i.isChatInputCommand()) return handleCommand(i);
  if (i.isModalSubmit() && i.customId.startsWith("announce:")) return onAnnounceModal(i);
  if (i.isModalSubmit() && i.customId === "show") return onShowcaseModal(i);
  if (i.isModalSubmit() && (await onCustomerModal(i))) return;
  if (i.isModalSubmit() && i.customId.startsWith("srvcmd:")) return runCommand(i, i.customId.slice(7), i.fields.getTextInputValue("cmd"));
  if (i.isButton()) {
    const [kind, a, b, c4] = i.customId.split(":");
    if (kind === "as" && a && b) return onAiButton(i, a, b);
    if (kind && a && b && (await onCustomerButton(i, kind, a, b, c4))) return;
    if (kind === "cm" && a && b && (await onCommunityButton(i, a, b))) return;
    if (kind === "ticket" && a === "open") return openTicket(i);
    if (kind === "ticket" && a && b) return ticketAction(i, a, b);
    if (kind === "srv" && a === "refresh" && b) return refreshStatus(i, b);
    if (kind === "srv" && a && b) {
      if (a === "open") return openPanel(i, b);
      if (a === "cmd") return askCommand(i, b);
      if (a === "logs") return showLogs(i, b);
      if (a === "backup") return makeBackup(i, b);
      if (a === "why") return findProblem(i, b);
      if (a === "start" || a === "stop" || a === "restart") return power(i, b, a);
    }
    if (kind === "notify" && a === "off") {
      const u = await linkedUser(i.user.id);
      if (u) await db.update(t.users).set({ discordNotify: false }).where(eq(t.users.id, u.id));
      return i.reply(note("🔕 DM 알림을 껐어요. `/알림설정` 으로 다시 켤 수 있어요."));
    }
  }
  if (i.isStringSelectMenu() && i.customId.startsWith("survey:")) {
    const id = i.customId.slice(7);
    const u = await linkedUser(i.user.id);
    if (!u) return i.reply(eph(card({ title: "먼저 연동해 주세요", body: "웹 계정과 연동하면 설문에 참여할 수 있어요.", buttons: [linkBtn("연동하기", "/api/auth/discord?next=/account")], tone: "warn" })));
    const s = await db.query.surveys.findFirst({ where: eq(t.surveys.id, id) });
    if (!s?.active || (s.closesAt && s.closesAt < new Date())) return i.reply(eph(note("마감된 설문이에요.", "warn")));
    const ins = await db.insert(t.surveyResponses).values({ surveyId: id, userId: u.id, choices: i.values.map(Number) }).onConflictDoNothing().returning();
    if (!ins.length) return i.reply(eph(note("이미 답했어요.", "warn")));
    return i.reply(eph(note("✅ 답해 주셔서 고마워요!", "ok")));
  }
}));

process.on("unhandledRejection", (e) => console.error("[bot] unhandled", e));
void client.login(env("DISCORD_BOT_TOKEN"));
