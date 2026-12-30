// 사용자가 봇을 자기 디스코드 서버에 초대해서 쓰는 기능:
// 서버 연결 · 자동 갱신 상태 패널 · 인게임 ↔ 디스코드 채팅 연동 · 디스코드 역할 = 마크 OP
import {
  PermissionFlagsBits, type ChatInputCommandInteraction, type Client, type TextChannel, type Message, type Guild, type Webhook,
} from "discord.js";
import WebSocket from "ws";
import { db, t, eq, and, inArray } from "@aude/db";
import { getServerAccess, can, appUrl, ops, logActivity } from "@aude/core";
import { mapUrl, linkUrl } from "@aude/core/env";
import { syncOps, features, joinLink } from "@aude/core/mcExtras";
import { card, note, eph, linkBtn, linkedUser, voxel, kindImg, type V2 } from "./util";
import { statusCard } from "./commands";

export const HOME = () => process.env.DISCORD_GUILD_ID ?? "";
export const isHome = (g: Guild | null | undefined) => !!g && g.id === HOME();

/** 봇 초대 링크 (관리 · 채팅 · 웹훅 · 역할 읽기 권한) */
export function inviteUrl(clientId: string) {
  const perms = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages | PermissionFlagsBits.EmbedLinks | PermissionFlagsBits.ReadMessageHistory
    | PermissionFlagsBits.ManageWebhooks | PermissionFlagsBits.UseApplicationCommands;
  return `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot%20applications.commands&permissions=${perms.toString()}`;
}

type Link = typeof t.discordGuildLinks.$inferSelect;
const linksOf = (guildId: string) => db.select().from(t.discordGuildLinks).where(eq(t.discordGuildLinks.guildId, guildId));

/** 명령에 서버를 안 골랐으면 이 디스코드에 연결된 서버 (하나일 때) */
export async function serverFor(i: ChatInputCommandInteraction): Promise<string | null> {
  const picked = i.options.getString("서버");
  if (picked) return picked;
  if (!i.guildId) return null;
  const ls = await linksOf(i.guildId);
  return ls.length === 1 ? ls[0]!.serverId : null;
}

/** 이 디스코드 서버의 관리자이면서, 그 Aude 서버를 관리할 수 있는 사람만 */
async function guard(i: ChatInputCommandInteraction, perm: Parameters<typeof can>[1] = "settings") {
  if (!i.inGuild() || !i.guild) { await i.reply(eph(note("디스코드 서버 안에서 써 주세요.", "warn"))); return null; }
  if (!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) { await i.reply(eph(note("이 디스코드 서버의 관리자만 할 수 있어요.", "bad"))); return null; }
  const u = await linkedUser(i.user.id);
  if (!u) { await i.reply(eph(card({ title: "먼저 연동해 주세요", body: "웹 계정과 디스코드를 연결해야 서버를 이을 수 있어요.", buttons: [linkBtn("연동하기", "/api/auth/discord?next=/account")], tone: "warn" }))); return null; }
  const id = await serverFor(i);
  if (!id) { await i.reply(eph(note("서버를 골라 주세요.", "warn"))); return null; }
  const access = await getServerAccess(id, u);
  if (!access || !can(access.role, perm)) { await i.reply(eph(note("그 서버를 관리할 권한이 없어요.", "bad"))); return null; }
  return { u, access, guild: i.guild };
}

// ───────── 명령 처리 ─────────
export async function handleGuildCommand(i: ChatInputCommandInteraction): Promise<boolean> {
  switch (i.commandName) {
    case "초대": {
      const id = process.env.DISCORD_CLIENT_ID || i.client.user.id;
      await i.reply(eph(card({
        title: "내 디스코드에 봇 초대하기",
        body: "1. 아래 버튼으로 봇을 내 디스코드 서버에 넣어요.\n2. 그 서버에서 `/연결` 로 내 마크 서버를 이어요.\n3. 상태 패널 · 채팅 연동 · OP 역할을 켤 수 있어요.",
        thumb: voxel("discord-bot"),
        buttons: [linkBtn("봇 초대하기", inviteUrl(id))],
      })));
      return true;
    }
    case "연결": {
      const g = await guard(i);
      if (!g) return true;
      const s = g.access.server;
      await db.insert(t.discordGuildLinks).values({ guildId: g.guild.id, guildName: g.guild.name, serverId: s.id, addedBy: g.u.id })
        .onConflictDoUpdate({ target: [t.discordGuildLinks.guildId, t.discordGuildLinks.serverId], set: { guildName: g.guild.name } });
      // 이 채널에 자동 갱신 상태 패널
      const ch = i.channel as TextChannel;
      const m = await ch.send(await statusCard(s)).catch(() => null);
      if (m) await db.update(t.discordGuildLinks).set({ channelId: ch.id, messageId: m.id }).where(and(eq(t.discordGuildLinks.guildId, g.guild.id), eq(t.discordGuildLinks.serverId, s.id)));
      await logActivity({ serverId: s.id, userId: g.u.id, action: "discord.linked", meta: { guild: g.guild.name } });
      await i.reply(eph(card({
        title: `${s.name} 을(를) 이었어요`,
        body: "이 채널의 상태 패널이 1분마다 바뀌어요.\n- `/채팅연동` 인게임 채팅을 이 채널과 이어요\n- `/op역할` 그 역할만 마크 OP 를 받아요\n- `/화이트리스트링크` · `/지도` 로 링크를 공유해요",
        thumb: kindImg(s.category),
        tone: "ok",
      })));
      return true;
    }
    case "연결해제": {
      const g = await guard(i);
      if (!g) return true;
      const [l] = await db.delete(t.discordGuildLinks).where(and(eq(t.discordGuildLinks.guildId, g.guild.id), eq(t.discordGuildLinks.serverId, g.access.server.id))).returning();
      if (l) stopChat(l.serverId);
      await i.reply(eph(note(l ? `🔌 **${g.access.server.name}** 연결을 끊었어요.` : "이어져 있지 않은 서버예요.", l ? "ok" : "warn")));
      return true;
    }
    case "채팅연동": {
      const g = await guard(i);
      if (!g) return true;
      const off = i.options.getBoolean("끄기") ?? false;
      const ch = (i.options.getChannel("채널") ?? i.channel) as TextChannel;
      const [l] = await db.update(t.discordGuildLinks).set({ chatChannelId: off ? null : ch.id }).where(and(eq(t.discordGuildLinks.guildId, g.guild.id), eq(t.discordGuildLinks.serverId, g.access.server.id))).returning();
      if (!l) { await i.reply(eph(note("먼저 `/연결` 로 서버를 이어 주세요.", "warn"))); return true; }
      if (off) stopChat(l.serverId);
      await i.reply(eph(note(off ? "💬 채팅 연동을 껐어요." : `💬 이제 <#${ch.id}> 와 인게임 채팅이 이어져요.`, "ok")));
      return true;
    }
    case "op역할": {
      const g = await guard(i);
      if (!g) return true;
      const role = i.options.getRole("역할");
      const [l] = await db.update(t.discordGuildLinks).set({ opRoleId: role?.id ?? null }).where(and(eq(t.discordGuildLinks.guildId, g.guild.id), eq(t.discordGuildLinks.serverId, g.access.server.id))).returning();
      if (!l) { await i.reply(eph(note("먼저 `/연결` 로 서버를 이어 주세요.", "warn"))); return true; }
      if (!role) { await i.reply(eph(note("OP 역할 연동을 껐어요. 지금 OP 는 그대로 둬요.", "ok"))); return true; }
      await i.deferReply(eph({ flags: 0 }));
      const r = await syncOpsFor(i.client, l).catch((e) => ({ error: String(e) }));
      await i.editReply("error" in r ? note(`설정은 저장했어요. 지금은 반영하지 못했어요: ${r.error}`, "warn") : card({
        title: "OP 를 역할에 맞췄어요",
        body: `<@&${role.id}> 역할이 있고 \`/닉네임\` 을 정한 사람만 OP 예요.\n추가 ${r.added.length ? r.added.join(", ") : "없음"}\n해제 ${r.removed.length ? r.removed.join(", ") : "없음"}`,
        tone: "ok",
        footer: "역할이 바뀌면 자동으로 다시 맞춰요",
      }));
      return true;
    }
    case "닉네임": {
      const u = await linkedUser(i.user.id);
      if (!u) { await i.reply(eph(note("먼저 `/연동` 으로 웹 계정을 이어 주세요.", "warn"))); return true; }
      const name = i.options.getString("이름", true).trim();
      if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) { await i.reply(eph(note("마크 닉네임은 영문 · 숫자 · _ 로 3~16자예요.", "bad"))); return true; }
      await db.update(t.users).set({ mcName: name }).where(eq(t.users.id, u.id));
      await i.reply(eph(card({ title: `마크 닉네임: ${name}`, body: "OP 역할 · 채팅 연동에서 이 이름을 써요.", thumb: `https://mc-heads.net/avatar/${encodeURIComponent(name)}/64`, tone: "ok" })));
      return true;
    }
    case "화이트리스트링크": case "지도": {
      const id = await serverFor(i);
      if (!id) { await i.reply(eph(note("서버를 골라 주세요.", "warn"))); return true; }
      const s = await db.query.servers.findFirst({ where: eq(t.servers.id, id) });
      if (!s) { await i.reply(eph(note("서버를 찾을 수 없어요.", "bad"))); return true; }
      const f = await features(s.id);
      if (i.commandName === "지도") {
        const m = f.map;
        if (!m?.public) { await i.reply(eph(note("이 서버는 지도가 꺼져 있거나 비공개예요.", "warn"))); return true; }
        await i.reply(card({ title: `${s.name} 실시간 지도`, body: m.state === "ON" ? "누구나 볼 수 있어요." : "준비 중이에요. 서버를 켜면 몇 분 뒤 열려요.", gallery: [voxel("sites")], buttons: [linkBtn("지도 열기", mapUrl(m.slug))] }));
        return true;
      }
      // 화이트리스트 링크는 서버 관리자만 만들 수 있고, 이미 켜져 있으면 누구나 볼 수 있다
      let j = f.join;
      if (!j?.on) {
        const u = await linkedUser(i.user.id);
        const access = u ? await getServerAccess(s.id, u) : null;
        if (!access || !can(access.role, "players")) { await i.reply(eph(note("화이트리스트 링크가 꺼져 있어요.", "warn"))); return true; }
        j = await joinLink(s, true);
      }
      await i.reply(card({ title: `${s.name} 들어오기`, body: "링크를 열면 바로 화이트리스트에 등록할 수 있어요.", thumb: kindImg(s.category), buttons: [linkBtn("등록하기", linkUrl(j.token))] }));
      return true;
    }
  }
  return false;
}

// ───────── 연결된 서버의 상태 패널 (1분마다) ─────────
export async function refreshGuildPanels(client: Client) {
  const links = await db.select().from(t.discordGuildLinks);
  for (const l of links) {
    // 웹에서 "봇 초대"로 이어진 서버: 처음 한 번 알림 채널에 상태 패널을 올린다
    if (!l.channelId) { await firstPanel(client, l).catch((e) => console.error("[guild-panel]", e)); continue; }
    if (!l.messageId) continue;
    const s = await db.query.servers.findFirst({ where: eq(t.servers.id, l.serverId) });
    if (!s || s.status === "DELETED") continue;
    const ch = (await client.channels.fetch(l.channelId).catch(() => null)) as TextChannel | null;
    const m = ch ? await ch.messages.fetch(l.messageId).catch(() => null) : null;
    if (!m) { await db.update(t.discordGuildLinks).set({ messageId: null }).where(eq(t.discordGuildLinks.id, l.id)); continue; }
    await m.edit(await statusCard(s) as V2).catch(() => undefined);
  }
}

/** 상태 패널을 올릴 채널: 시스템 채널 → 이름에 상태/서버가 들어간 채널 → 글을 쓸 수 있는 첫 채널 */
async function firstPanel(client: Client, l: Link) {
  const guild = await client.guilds.fetch(l.guildId).catch(() => null);
  if (!guild) return;
  const s = await db.query.servers.findFirst({ where: eq(t.servers.id, l.serverId) });
  if (!s || s.status === "DELETED") return;
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  const chans = [...(await guild.channels.fetch()).values()].filter((c): c is TextChannel => !!c && c.isTextBased() && "send" in c && c.type === 0);
  const ok = (c: TextChannel) => !!me && c.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
  const sys = guild.systemChannel && ok(guild.systemChannel) ? guild.systemChannel : null;
  const ch = sys ?? chans.find((c) => /상태|서버|status|server|봇|bot/i.test(c.name) && ok(c)) ?? chans.find(ok);
  if (!ch) return;
  const m = await ch.send(await statusCard(s) as V2).catch(() => null);
  if (!m) return;
  await db.update(t.discordGuildLinks).set({ channelId: ch.id, messageId: m.id }).where(eq(t.discordGuildLinks.id, l.id));
  await ch.send(card({
    title: `${s.name} 을(를) 이었어요`,
    body: "위 상태 패널이 1분마다 바뀌어요.\n- `/서버상태` 로 켜고 끌 수 있어요\n- `/채팅연동` 인게임 채팅을 채널과 이어요\n- 다른 채널로 옮기려면 그 채널에서 `/연결` 을 써 주세요",
    thumb: kindImg(s.category),
    tone: "ok",
  }) as V2).catch(() => undefined);
}

// ───────── 디스코드 역할 = 마크 OP ─────────
async function syncOpsFor(client: Client, l: Link) {
  if (!l.opRoleId) return { added: [], removed: [] };
  const s = await db.query.servers.findFirst({ where: eq(t.servers.id, l.serverId) });
  if (!s || s.category !== "MINECRAFT" || s.status !== "ACTIVE") return { added: [], removed: [] };
  const guild = await client.guilds.fetch(l.guildId);
  await guild.members.fetch().catch(() => undefined);
  const role = await guild.roles.fetch(l.opRoleId);
  const ids = [...(role?.members.keys() ?? [])];
  const users = ids.length ? await db.select({ mcName: t.users.mcName }).from(t.users).where(inArray(t.users.discordId, ids)) : [];
  const names = users.map((x) => x.mcName).filter((x): x is string => !!x);
  const r = await syncOps(s, names);
  if (r.added.length || r.removed.length) await logActivity({ serverId: s.id, action: "discord.op_sync", meta: r });
  return r;
}
export async function syncAllOps(client: Client, guildId?: string) {
  const links = await db.select().from(t.discordGuildLinks);
  for (const l of links) if (l.opRoleId && (!guildId || l.guildId === guildId)) await syncOpsFor(client, l).catch((e) => console.error("[op-sync]", e));
}

// ───────── 인게임 ↔ 디스코드 채팅 ─────────
const chats = new Map<string, { ws: WebSocket; channelId: string; closed: boolean }>();
const hooks = new Map<string, Webhook>();
// "[12:00:00 INFO]: <Steve> 안녕" / "[Not Secure] <Steve> 안녕" / "Steve joined the game"
const CHAT = /\]:\s*(?:\[Not Secure\]\s*)?<([A-Za-z0-9_.]{2,17})>\s(.+)$/;
const JOIN = /\]:\s*([A-Za-z0-9_.]{2,17}) (joined|left) the game$/;

async function hookFor(ch: TextChannel) {
  const hit = hooks.get(ch.id);
  if (hit) return hit;
  const list = await ch.fetchWebhooks().catch(() => null);
  const h = list?.find((w) => w.name === "Audest 채팅" && w.token) ?? (await ch.createWebhook({ name: "Audest 채팅" }).catch(() => null));
  if (h) hooks.set(ch.id, h);
  return h;
}

function stopChat(serverId: string) {
  const c = chats.get(serverId);
  if (!c) return;
  c.closed = true;
  try { c.ws.close(); } catch { /* ignore */ }
  chats.delete(serverId);
}

async function startChat(client: Client, l: Link) {
  const s = await db.query.servers.findFirst({ where: eq(t.servers.id, l.serverId) });
  if (!s || s.backend !== "PTERODACTYL" || s.status !== "ACTIVE" || !l.chatChannelId) return;
  const ch = (await client.channels.fetch(l.chatChannelId).catch(() => null)) as TextChannel | null;
  if (!ch) return;
  const conn = await ops.consoleConnection(s).catch(() => null);
  if (!conn || conn.kind !== "ptero") return;
  const ws = new WebSocket(conn.socket, { headers: { Origin: (process.env.PTERO_URL ?? "").replace(/\/$/, "") } });
  const entry = { ws, channelId: ch.id, closed: false };
  chats.set(s.id, entry);
  ws.on("open", () => ws.send(JSON.stringify({ event: "auth", args: [conn.token] })));
  ws.on("message", async (raw) => {
    const m = JSON.parse(raw.toString()) as { event: string; args?: string[] };
    if (m.event === "token expiring" || m.event === "token expired") {
      const n = await ops.consoleConnection(s).catch(() => null);
      if (n?.kind === "ptero") ws.send(JSON.stringify({ event: "auth", args: [n.token] }));
      return;
    }
    if (m.event !== "console output" || !m.args?.[0]) return;
    const line = m.args[0].replace(/\x1b\[[0-9;]*m/g, "");
    const chat = CHAT.exec(line);
    if (chat) {
      const [, name, text] = chat;
      if (text!.startsWith("[디스코드]")) return;
      const h = await hookFor(ch);
      const content = text!.replace(/@(everyone|here)/g, "@​$1").slice(0, 1900);
      if (h) await h.send({ username: `${name} · 마크`, avatarURL: `https://mc-heads.net/avatar/${encodeURIComponent(name!.replace(/^\./, ""))}/64`, content, allowedMentions: { parse: [] } }).catch(() => undefined);
      else await ch.send({ content: `**${name}**: ${content}`, allowedMentions: { parse: [] } }).catch(() => undefined);
      return;
    }
    const j = JOIN.exec(line);
    if (j) await ch.send(note(`${j[2] === "joined" ? "🟢" : "⚫"} **${j[1]}** 님이 ${j[2] === "joined" ? "들어왔어요" : "나갔어요"}`, j[2] === "joined" ? "ok" : "brand")).catch(() => undefined);
  });
  ws.on("close", () => { if (!entry.closed) chats.delete(s.id); });
  ws.on("error", () => { try { ws.close(); } catch { /* ignore */ } });
}

/** 1분마다: 연동이 켜진 서버는 연결을 열어 두고, 꺼진 것은 닫는다 */
export async function keepChats(client: Client) {
  const links = await db.select().from(t.discordGuildLinks);
  const want = new Map(links.filter((l) => l.chatChannelId).map((l) => [l.serverId, l]));
  for (const [sid, c] of chats) if (!want.has(sid) || want.get(sid)!.chatChannelId !== c.channelId) stopChat(sid);
  for (const [sid, l] of want) if (!chats.has(sid)) await startChat(client, l).catch((e) => console.error("[chat]", e));
}

/** 디스코드 → 마크: 연동 채널에 쓴 말을 인게임에 보여 준다 */
export async function chatToGame(msg: Message) {
  if (!msg.guildId || msg.author.bot || msg.webhookId || !msg.content.trim()) return;
  const links = await db.select().from(t.discordGuildLinks).where(and(eq(t.discordGuildLinks.guildId, msg.guildId), eq(t.discordGuildLinks.chatChannelId, msg.channelId)));
  for (const l of links) {
    const s = await db.query.servers.findFirst({ where: eq(t.servers.id, l.serverId) });
    if (!s || s.status !== "ACTIVE") continue;
    const name = (msg.member?.displayName ?? msg.author.username).slice(0, 32);
    const text = msg.cleanContent.replace(/\s+/g, " ").slice(0, 200);
    const json = JSON.stringify(["", { text: "[디스코드] ", color: "#8b6bff" }, { text: `${name}: `, color: "white" }, { text, color: "gray" }]);
    await ops.command(s, `tellraw @a ${json}`).catch(() => undefined);
  }
}
