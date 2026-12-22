// 디스코드 커뮤니티: 활동 점수(채팅 · 출석 · 초대) → 할인 쿠폰 교환, 공지 구독 역할, 고객 역할(고객 전용 채널),
// 프로젝트 자랑, 추천 링크, 경품 추첨. 활동 점수는 결제 포인트와 따로다 (포인트는 결제로만 늘어난다).
import {
  ButtonStyle, ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, type Collection, type Invite,
  type ChatInputCommandInteraction, type ButtonInteraction, type ModalSubmitInteraction, type Message, type GuildMember, type Guild, type Client, type TextChannel,
} from "discord.js";
import { randomBytes } from "node:crypto";
import { db, t, eq, and, desc, sql, inArray, isNotNull } from "@aude/db";
import { refCodeOf } from "@aude/core/referral";
import { card, note, eph, btn, linkBtn, linkedUser, cfg, setCfg, isStaff, rewards, kstDay, voxel } from "./util";

// ───── 활동 점수 ─────
async function addScore(discordId: string, n: number, patch: Partial<typeof t.discordActivity.$inferInsert> = {}) {
  await db.insert(t.discordActivity).values({ discordId, score: n, total: n, ...patch })
    .onConflictDoUpdate({ target: t.discordActivity.discordId, set: { score: sql`${t.discordActivity.score} + ${n}`, total: sql`${t.discordActivity.total} + ${n}`, ...patch } });
}
const me = (id: string) => db.query.discordActivity.findFirst({ where: eq(t.discordActivity.discordId, id) });

/** 채팅: 쿨다운 · 하루 한도 안에서 */
export async function onChatScore(m: Message) {
  if (m.author.bot || m.content.length < 5) return;
  const r = await rewards(), a = await me(m.author.id), day = kstDay();
  if (a?.lastChatAt && Date.now() - a.lastChatAt.getTime() < r.chatCooldownSec * 1000) return;
  const used = a?.day === day ? a.dayChat : 0;
  if (used + r.chat > r.chatDailyCap) return;
  await addScore(m.author.id, r.chat, { lastChatAt: new Date(), day, dayChat: used + r.chat });
}

// ───── 초대 보상: 들어온 사람이 누구 초대 링크를 썼는지 ─────
const uses = new Map<string, Map<string, { uses: number; inviter: string | null }>>();
const snap = (list: Collection<string, Invite>) => new Map([...list.values()].map((x) => [x.code, { uses: x.uses ?? 0, inviter: x.inviter?.id ?? null }]));
export async function cacheInvites(g: Guild) { const l = await g.invites.fetch().catch(() => null); if (l) uses.set(g.id, snap(l)); }
export async function onJoinInvite(m: GuildMember) {
  const before = uses.get(m.guild.id); const now = await m.guild.invites.fetch().catch(() => null);
  if (!now) return; uses.set(m.guild.id, snap(now));
  const used = [...now.values()].find((x) => (x.uses ?? 0) > (before?.get(x.code)?.uses ?? 0));
  const inviter = used?.inviter?.id;
  if (!inviter || inviter === m.id || m.user.bot) return;
  // 계정이 7일 안 된 사람은 보상하지 않는다 (부계정 막기)
  if (Date.now() - m.user.createdTimestamp < 7 * 86400_000) return;
  const was = await me(m.id);
  if (was?.invitedBy) return; // 한 사람은 한 번만
  await db.insert(t.discordActivity).values({ discordId: m.id, invitedBy: inviter }).onConflictDoUpdate({ target: t.discordActivity.discordId, set: { invitedBy: inviter } });
  const r = await rewards();
  await addScore(inviter, r.invite);
  await db.update(t.discordActivity).set({ invites: sql`${t.discordActivity.invites} + 1` }).where(eq(t.discordActivity.discordId, inviter));
}

// ───── 쿠폰 교환표 ─────
export const SHOP = [{ cost: 300, percent: 10 }, { cost: 800, percent: 20 }, { cost: 1500, percent: 30 }] as const;
const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code = () => `DC-${Array.from(randomBytes(8), (x) => ALPHA[x % ALPHA.length]).join("")}`;

export async function handleCommunity(i: ChatInputCommandInteraction): Promise<boolean> {
  switch (i.commandName) {
    case "출석": {
      const r = await rewards(), a = await me(i.user.id), day = kstDay(), yday = kstDay(new Date(Date.now() - 86400_000));
      if (a?.lastAttend === day) { await i.reply(eph(note("오늘은 이미 출석했어요. 내일 또 와요!"))); return true; }
      const streak = a?.lastAttend === yday ? a.streak + 1 : 1;
      const n = r.attendance + Math.min(streak - 1, 10) * r.attendanceStreakBonus;
      await addScore(i.user.id, n, { lastAttend: day, streak });
      await i.reply(note(`✅ <@${i.user.id}> 출석! **+${n}점** · ${streak}일 연속`, "ok"));
      return true;
    }
    case "활동": {
      const a = await me(i.user.id);
      const [rank] = await db.select({ n: sql<number>`count(*)::int` }).from(t.discordActivity).where(sql`${t.discordActivity.total} > ${a?.total ?? 0}`);
      await i.reply(eph(card({
        title: "내 활동 점수",
        body: `**${(a?.score ?? 0).toLocaleString()}점** (지금까지 ${(a?.total ?? 0).toLocaleString()}점 · ${(rank?.n ?? 0) + 1}등)\n출석 ${a?.streak ?? 0}일 연속 · 초대 ${a?.invites ?? 0}명\n\n채팅 · \`/출석\` · 친구 초대로 모아요.\n${SHOP.map((x) => `**${x.cost}점** → 서버 ${x.percent}% 할인 쿠폰`).join("\n")}`,
        thumb: voxel("sites"),
        buttons: SHOP.map((x) => btn(`cm:buy:${x.cost}`, `${x.percent}% 쿠폰 받기`, (a?.score ?? 0) >= x.cost ? ButtonStyle.Success : ButtonStyle.Secondary)),
      })));
      return true;
    }
    case "공지구독": {
      if (!i.inGuild() || !i.guild) { await i.reply(eph(note("디스코드 서버 안에서 써 주세요.", "warn"))); return true; }
      const role = await subscribeRole(i.guild);
      const m = await i.guild.members.fetch(i.user.id);
      const on = !m.roles.cache.has(role);
      if (on) await m.roles.add(role).catch(() => undefined); else await m.roles.remove(role).catch(() => undefined);
      await i.reply(eph(note(on ? "🔔 공지가 올라오면 알림을 받아요." : "🔕 공지 알림을 껐어요.", "ok")));
      return true;
    }
    case "자랑": {
      const modal = new ModalBuilder().setCustomId("show").setTitle("내 프로젝트 자랑하기").addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("title").setLabel("이름").setStyle(TextInputStyle.Short).setMaxLength(80).setRequired(true)),
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("body").setLabel("소개").setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true)),
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("link").setLabel("주소 · 링크 (선택)").setPlaceholder("play.myserver.kr 또는 https://...").setStyle(TextInputStyle.Short).setMaxLength(200).setRequired(false)),
      );
      await i.showModal(modal);
      return true;
    }
    case "추천": {
      const u = await linkedUser(i.user.id);
      if (!u) { await i.reply(eph(note("먼저 `/연동` 으로 웹 계정과 연결해 주세요.", "warn"))); return true; }
      const c = await refCodeOf(u.id);
      await i.reply(eph(card({ title: "추천 링크", body: `친구가 이 링크로 가입해서 결제하면 나에게 보상이 쌓여요.\n\`${c}\``, thumb: voxel("sites"), buttons: [linkBtn("링크 열기", `/register?ref=${encodeURIComponent(c)}`), linkBtn("추천 현황", "/event")] })));
      return true;
    }
  }
  return false;
}

async function subscribeRole(g: Guild) {
  const id = await cfg("announceRoleId");
  if (id && g.roles.cache.has(id)) return id;
  const r = await g.roles.create({ name: "공지 알림", mentionable: true, reason: "공지 구독" });
  await setCfg("announceRoleId", r.id);
  return r.id;
}

export async function onCommunityButton(i: ButtonInteraction, a: string, b: string): Promise<boolean> {
  if (a === "buy") {
    const item = SHOP.find((x) => x.cost === Number(b));
    if (!item) return true;
    const u = await linkedUser(i.user.id);
    if (!u) return i.reply(eph(note("쿠폰은 웹 계정에 넣어 드려요. 먼저 `/연동` 해 주세요.", "warn"))), true;
    // 점수를 먼저 빼고 (모자라면 안 빠진다) 쿠폰을 만든다
    const [ok] = await db.update(t.discordActivity).set({ score: sql`${t.discordActivity.score} - ${item.cost}` }).where(and(eq(t.discordActivity.discordId, i.user.id), sql`${t.discordActivity.score} >= ${item.cost}`)).returning();
    if (!ok) return i.reply(eph(note(`점수가 모자라요. ${item.cost}점이 필요해요.`, "warn"))), true;
    const c = code();
    await db.insert(t.coupons).values({ code: c, percentOff: item.percent, maxUses: 1, perUser: 1, ownerUserId: u.id, appliesTo: ["NEW_SERVER", "RENEWAL", "UPGRADE", "POOL", "POOL_RENEWAL", "POOL_UPGRADE"], expiresAt: new Date(Date.now() + 30 * 86400_000) });
    return i.reply(eph(card({ title: `${item.percent}% 할인 쿠폰을 받았어요`, body: `\`${c}\`\n30일 안에 쓸 수 있어요. 결제할 때 가장 큰 할인이 자동으로 붙어요.`, tone: "ok", buttons: [linkBtn("내 쿠폰", "/event")] }))), true;
  }
  if (a === "join") {
    const key = `giveaway:${b}`, raw = await cfg(key);
    if (!raw) return i.reply(eph(note("끝난 추첨이에요.", "warn"))), true;
    const g = JSON.parse(raw) as Giveaway;
    if (g.people.includes(i.user.id)) return i.reply(eph(note("이미 참여했어요. 결과를 기다려 주세요!"))), true;
    g.people.push(i.user.id); await setCfg(key, JSON.stringify(g));
    return i.reply(eph(note(`🎉 참여했어요! 지금 ${g.people.length}명`, "ok"))), true;
  }
  return false;
}

export async function onShowcaseModal(i: ModalSubmitInteraction) {
  const id = await cfg("showcaseChannelId");
  const ch = ((id ? await i.client.channels.fetch(id).catch(() => null) : null) as TextChannel | null) ?? (i.channel as TextChannel);
  const link = i.fields.getTextInputValue("link").trim();
  await ch.send(card({ title: i.fields.getTextInputValue("title"), body: `${i.fields.getTextInputValue("body")}${link ? `\n\n🔗 ${link}` : ""}\n\n-# <@${i.user.id}> 님의 프로젝트`, thumb: i.user.displayAvatarURL({ size: 128 }), buttons: /^https?:\/\//.test(link) ? [linkBtn("열기", link)] : undefined }));
  return i.reply(eph(note(`✅ <#${ch.id}> 에 올렸어요.`, "ok")));
}

// ───── 고객 역할: 쓰고 있는 서버가 있으면 "고객", 유료 서버가 있으면 "후원 고객" (고객 전용 채널용) ─────
export async function syncCustomerRoles(client: Client) {
  const g = client.guilds.cache.get(process.env.DISCORD_GUILD_ID ?? "");
  const role = await cfg("customerRoleId");
  if (!g || !role || !g.roles.cache.has(role)) return;
  const linked = await db.select({ id: t.users.id, discordId: t.users.discordId }).from(t.users).where(isNotNull(t.users.discordId));
  const active = new Set((await db.selectDistinct({ id: t.servers.ownerId }).from(t.servers).where(inArray(t.servers.status, ["ACTIVE"]))).map((x) => x.id));
  for (const u of linked) {
    const m = g.members.cache.get(u.discordId!);
    if (!m) continue;
    const want = active.has(u.id), has = m.roles.cache.has(role);
    if (want && !has) await m.roles.add(role, "서버를 쓰는 고객").catch(() => undefined);
    if (!want && has) await m.roles.remove(role, "쓰는 서버가 없음").catch(() => undefined);
  }
}

// ───── 경품 추첨 ─────
type Giveaway = { prize: string; endsAt: number; winners: number; channelId: string; people: string[] };
export async function startGiveaway(i: ChatInputCommandInteraction) {
  if (!(await isStaff(i.guild?.members.cache.get(i.user.id)))) return i.reply(eph(note("운영진만 쓸 수 있어요.", "bad")));
  const prize = i.options.getString("상품", true), hours = i.options.getInteger("시간") ?? 24, winners = i.options.getInteger("인원") ?? 1;
  const endsAt = Date.now() + hours * 3600_000;
  const m = await (i.channel as TextChannel).send(card({ title: `🎁 경품 추첨 · ${prize}`, body: `버튼을 누르면 참여해요.\n당첨 ${winners}명 · <t:${Math.floor(endsAt / 1000)}:R> 끝나요`, gallery: [voxel("minecraft")], buttons: [btn("cm:join:pending", "참여하기", ButtonStyle.Primary)] }));
  // 메시지 ID 로 버튼을 다시 만든다
  await m.edit(card({ title: `🎁 경품 추첨 · ${prize}`, body: `버튼을 누르면 참여해요.\n당첨 ${winners}명 · <t:${Math.floor(endsAt / 1000)}:R> 끝나요`, gallery: [voxel("minecraft")], buttons: [btn(`cm:join:${m.id}`, "참여하기", ButtonStyle.Primary)] }));
  await setCfg(`giveaway:${m.id}`, JSON.stringify({ prize, endsAt, winners, channelId: m.channelId, people: [] } satisfies Giveaway));
  return i.reply(eph(note("🎁 추첨을 올렸어요.", "ok")));
}

export async function endGiveaways(client: Client) {
  const rows = await db.select().from(t.discordConfig).where(sql`${t.discordConfig.key} like 'giveaway:%'`);
  for (const r of rows) {
    const g = JSON.parse(r.value) as Giveaway;
    if (g.endsAt > Date.now()) continue;
    await db.delete(t.discordConfig).where(eq(t.discordConfig.key, r.key));
    const pool = [...g.people], won: string[] = [];
    while (pool.length && won.length < g.winners) won.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]!);
    const ch = (await client.channels.fetch(g.channelId).catch(() => null)) as TextChannel | null;
    await ch?.send(card({ title: `🎉 ${g.prize} 당첨!`, body: won.length ? `${won.map((x) => `<@${x}>`).join(" ")} 축하해요!\n참여 ${g.people.length}명 · 운영진이 DM 으로 연락할게요.` : "참여한 사람이 없어서 당첨자가 없어요.", tone: "ok" })).catch(() => undefined);
  }
}

/** 활동 순위 (안내용) */
export async function topActivity(n = 5) {
  return db.select().from(t.discordActivity).orderBy(desc(t.discordActivity.total)).limit(n);
}
