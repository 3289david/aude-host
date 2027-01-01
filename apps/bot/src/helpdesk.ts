// 디스코드 안내 데스크: 물어보기(AI 답) · 서버 상담 · 가이드 찾기 · 안내 패널 · 공지 · 채널 단순화
import {
  ChannelType, PermissionFlagsBits, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder,
  type ChatInputCommandInteraction, type AutocompleteInteraction, type ModalSubmitInteraction, type Message, type Guild, type TextChannel, type Client,
} from "discord.js";
import { db, t, asc, inArray } from "@aude/db";
import { chat, llmReady } from "@aude/core/llm";
import { launchFact } from "@aude/core/launch";
import { SUPPORT_SYSTEM } from "@aude/core/supportChat";
import { advise } from "@aude/core/advisor";
import { docsUrl } from "@aude/core/env";
import { FAQ, DOCS } from "../../web/src/lib/help";
import { cfg, setCfg, card, note, eph, linkBtn, btn, voxel, isStaff, type V2 } from "./util";

// ───── 물어보기 ─────
const FAQ_TEXT = FAQ.flatMap((g) => g.items.map((f) => `Q. ${f.q}\nA. ${f.a}`)).join("\n").slice(0, 9000);
const SYSTEM = `${SUPPORT_SYSTEM.replace(/- 환불·결제 확인·계정 문제·장애처럼 사람이 직접 처리해야 하는 일이면[\s\S]*$/, "")}
- 지금은 디스코드에서 답한다. 사람이 직접 봐야 하는 일(환불 · 결제 확인 · 계정 문제 · 장애)은 '문의 열기' 버튼이나 웹 고객지원을 안내한다.
- 관련 가이드가 있으면 주소를 붙인다. 답은 4문장 안쪽.

자주 묻는 질문:
${FAQ_TEXT}`;

/** 한 사람이 너무 자주 묻지 않게 (10분에 8번) */
const asked = new Map<string, number[]>();
function allow(userId: string) {
  const now = Date.now(), list = (asked.get(userId) ?? []).filter((x) => now - x < 600_000);
  if (list.length >= 8) return false;
  list.push(now); asked.set(userId, list);
  if (asked.size > 5000) asked.clear();
  return true;
}

/** 질문에 맞는 가이드 (제목 · 설명에 겹치는 말이 많은 것) */
function guidesFor(q: string, n = 2) {
  const words = q.toLowerCase().split(/[\s,.?!]+/).filter((w) => w.length >= 2);
  return DOCS.map((d) => ({ d, s: words.filter((w) => `${d.title} ${d.desc}`.toLowerCase().includes(w)).length })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.d);
}

export async function answer(question: string): Promise<V2> {
  const docs = guidesFor(question);
  const buttons = [...docs.map((d) => linkBtn(d.title.slice(0, 40), docsUrl(`/${d.slug}`))), btn("ticket:open", "문의 열기")];
  if (!llmReady()) return card({ title: "물어보기", body: "지금은 답을 만들 수 없어요. 가이드를 보거나 문의를 열어 주세요.", buttons, tone: "warn" });
  const r = await chat({ messages: [{ role: "system", content: SYSTEM + (await launchFact()) }, { role: "user", content: question.slice(0, 1500) }], maxTokens: 600, temperature: 0.3 }).catch(() => null);
  return card({ title: "오드 도우미", body: (r?.text.trim() || "지금은 답하지 못했어요. 잠시 뒤 다시 물어봐 주세요.").replace(/\[\[상담원\]\]/g, "").slice(0, 3500), thumb: voxel("sites"), buttons, footer: "틀릴 수 있어요. 중요한 일은 문의로 확인해 주세요" });
}

/** 질문 채널에 쓴 글에 바로 답한다 */
export async function onAskChannel(m: Message) {
  if (m.author.bot || !m.content.trim() || m.content.length < 4) return false;
  const ch = await cfg("askChannelId");
  if (!ch || m.channelId !== ch) return false;
  if (!allow(m.author.id)) { await m.react("⏳").catch(() => undefined); return true; }
  await (m.channel as TextChannel).sendTyping().catch(() => undefined);
  await m.reply({ ...(await answer(m.content)), allowedMentions: { repliedUser: false } }).catch(() => undefined);
  return true;
}

// ───── 명령 ─────
export async function handleHelpdesk(i: ChatInputCommandInteraction): Promise<boolean> {
  switch (i.commandName) {
    case "물어보기": {
      if (!allow(i.user.id)) { await i.reply(eph(note("조금 뒤에 다시 물어봐 주세요.", "warn"))); return true; }
      await i.deferReply();
      await i.editReply(await answer(i.options.getString("질문", true)));
      return true;
    }
    case "상담": {
      if (!allow(i.user.id)) { await i.reply(eph(note("조금 뒤에 다시 물어봐 주세요.", "warn"))); return true; }
      await i.deferReply(eph({ flags: 0 }));
      const a = await advise(i.options.getString("내용", true).slice(0, 1000)).catch((e) => e instanceof Error ? e.message : "상담하지 못했어요.");
      if (typeof a === "string") { await i.editReply(note(a, "warn")); return true; }
      await i.editReply(card({
        title: "AI 서버 상담",
        body: a.answer,
        thumb: voxel("minecraft"),
        items: a.picks.map((p) => ({ text: `### ${p.kind} · ${p.plan}\nRAM ${p.memoryMb >= 1024 ? `${p.memoryMb / 1024}GB` : `${p.memoryMb}MB`} · ${p.free ? "무료" : `30일 ${p.priceKrw.toLocaleString()}원`}\n${p.why}`, button: linkBtn(p.free ? "무료로 만들기" : "주문하기", p.href) })),
        buttons: [linkBtn("웹에서 더 물어보기", "/advisor")],
        footer: a.tips.join(" · ").slice(0, 200) || undefined,
      }));
      return true;
    }
    case "가이드": {
      const slug = i.options.getString("주제");
      const d = slug ? DOCS.find((x) => x.slug === slug) : null;
      if (!d) {
        await i.reply(eph(card({ title: "사용 가이드", body: "`/가이드 주제` 에서 이름을 적으면 바로 찾아 줘요.", thumb: voxel("sites"), buttons: [linkBtn("모든 가이드", docsUrl("/")), linkBtn("자주 묻는 질문", docsUrl("/faq"))] })));
        return true;
      }
      await i.reply(eph(card({ title: d.title, body: d.desc, thumb: voxel("sites"), buttons: [linkBtn("가이드 열기", docsUrl(`/${d.slug}`))], footer: `${d.minutes}분이면 읽어요` })));
      return true;
    }
    case "공지": {
      if (!(await isStaff(i.guild?.members.cache.get(i.user.id)))) { await i.reply(eph(note("운영진만 쓸 수 있어요.", "bad"))); return true; }
      const ping = i.options.getString("알림") ?? "none";
      const modal = new ModalBuilder().setCustomId(`announce:${ping}`).setTitle("공지 보내기").addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("title").setLabel("제목").setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true)),
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("body").setLabel("내용").setStyle(TextInputStyle.Paragraph).setMaxLength(3000).setRequired(true)),
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("link").setLabel("버튼 링크 (선택)").setPlaceholder("https://audest.kr/blog/...").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(300)),
      );
      await i.showModal(modal);
      return true;
    }
  }
  return false;
}

export async function guideAutocomplete(i: AutocompleteInteraction) {
  const q = i.options.getFocused().toLowerCase();
  const hit = DOCS.filter((d) => !q || d.title.toLowerCase().includes(q) || d.desc.toLowerCase().includes(q)).slice(0, 25);
  await i.respond(hit.map((d) => ({ name: d.title.slice(0, 100), value: d.slug })));
}

// ───── 공지 ─────
export async function postAnnouncement(client: Client, a: { title: string; body: string; link?: string | null; ping?: "everyone" | "here" | "role" | "none" }, fallback?: TextChannel | null) {
  const id = await cfg("announceChannelId");
  const ch = (id ? await client.channels.fetch(id).catch(() => null) : null) as TextChannel | null ?? fallback ?? null;
  if (!ch?.isTextBased()) throw new Error("공지 채널이 없어요. `/설정 단순화` 로 채널을 만들어 주세요.");
  const msg = card({ title: `📢 ${a.title}`, body: a.body, tone: "brand", buttons: a.link && /^https?:\/\//.test(a.link) ? [linkBtn("자세히 보기", a.link)] : undefined });
  const role = a.ping === "role" ? await cfg("announceRoleId") : null;
  if (role) await ch.send({ content: `<@&${role}>`, allowedMentions: { roles: [role] } });
  else if (a.ping === "everyone" || a.ping === "here") await ch.send({ content: `@${a.ping}`, allowedMentions: { parse: ["everyone"] } });
  const m = await ch.send(msg);
  // 공지 채널(뉴스 채널)이면 팔로우한 서버에도 퍼진다
  if ((ch.type as ChannelType) === ChannelType.GuildAnnouncement) await m.crosspost().catch(() => undefined);
  return ch;
}

export async function onAnnounceModal(i: ModalSubmitInteraction) {
  if (!(await isStaff(i.guild?.members.cache.get(i.user.id)))) return i.reply(eph(note("운영진만 쓸 수 있어요.", "bad")));
  const ping = i.customId.split(":")[1] as "everyone" | "here" | "role" | "none";
  try {
    const ch = await postAnnouncement(i.client, { title: i.fields.getTextInputValue("title"), body: i.fields.getTextInputValue("body"), link: i.fields.getTextInputValue("link") || null, ping }, i.channel as TextChannel);
    return i.reply(eph(note(`✅ <#${ch.id}> 에 공지를 올렸어요.`, "ok")));
  } catch (e) { return i.reply(eph(note(e instanceof Error ? e.message : "올리지 못했어요.", "bad"))); }
}

// ───── 안내 패널: 시작하기 · 쓸 수 있는 것 · 규칙 · 링크 · 문의를 한 메시지에 ─────
export async function guideCard(): Promise<V2> {
  const rules = await cfg("rulesText");
  const links = await db.select().from(t.linktreeLinks).orderBy(asc(t.linktreeLinks.sortOrder)).catch(() => []);
  const ask = await cfg("askChannelId");
  return card({
    title: "Audest 안내",
    body: "마크 · 봇 · 웹사이트 서버를 쉽게 쓰는 호스팅이에요.",
    gallery: [voxel("minecraft"), voxel("discord-bot"), voxel("sites")],
    items: [
      { text: "### 시작하기\n1. 웹에서 가입해요.\n2. 계정을 연동하면 여기서 서버를 켜고 끌 수 있어요." },
      { text: `### 궁금하면\n${ask ? `<#${ask}> 에 그냥 물어보면 바로 답해 줘요.` : "`/물어보기` 로 물어보면 바로 답해 줘요."}\n\`/상담\` 어떤 서버가 맞는지 골라 줘요\n\`/가이드\` 사용 가이드를 찾아 줘요` },
      { text: "### 말로 다 하기\n봇에게 DM 하거나 `/ai` 로 말하면 서버 사기 · 결제 · 연장 · 도메인 · 설정을 AI 가 다 해 줘요.\n-# 명령으로 하려면 `/도움말`" },
      ...(rules ? [{ text: `### 규칙\n${rules.slice(0, 900)}` }] : []),
      ...(links.length ? [{ text: `### 링크\n${links.slice(0, 6).map((l) => `[${l.label}](${l.url})`).join(" · ")}` }] : []),
    ],
    buttons: [linkBtn("가입하기", "/trial"), linkBtn("계정 연동", "/api/auth/discord?next=/account"), linkBtn("사용 가이드", docsUrl("/")), btn("ticket:open", "문의 열기", ButtonStyle.Primary)],
  });
}

export async function guidePanel(client: Client) {
  const chId = await cfg("guideChannelId");
  if (!chId) return;
  const ch = (await client.channels.fetch(chId).catch(() => null)) as TextChannel | null;
  if (!ch?.isTextBased()) return;
  const mid = await cfg("guideMessageId");
  const payload = await guideCard();
  const existing = mid ? await ch.messages.fetch(mid).catch(() => null) : null;
  if (existing) await existing.edit(payload).catch(() => undefined);
  else { const m = await ch.send(payload); await setCfg("guideMessageId", m.id); }
}

// ───── 채널 단순화: 공지 · 안내 · 질문 · 상태 + 문의, 운영진 로그 하나 ─────
/** 예전에 봇이 만든 채널 (설정에 저장된 것) */
const OLD_KEYS = ["guideChannelId", "askChannelId", "showcaseChannelId", "loungeChannelId", "welcomeChannelId", "nodePanelChannelId", "statsChannelId", "linktreeChannelId", "rulesChannelId", "serverLogChannelId", "paymentLogChannelId", "errorLogChannelId", "adminLogChannelId", "modLogChannelId", "crashWatchChannelId"];
const LOG_KEYS = ["serverLogChannelId", "paymentLogChannelId", "errorLogChannelId", "adminLogChannelId", "modLogChannelId", "crashWatchChannelId"];

export async function simplifyChannels(guild: Guild, removeOld: boolean): Promise<V2> {
  const old = new Set((await Promise.all(OLD_KEYS.map((k) => cfg(k)))).filter((x): x is string => !!x));
  const everyone = guild.roles.everyone.id;
  const staffRole = await cfg("staffRoleId");
  const readOnly = [{ id: everyone, allow: [PermissionFlagsBits.ViewChannel], deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads] }, { id: guild.client.user.id, allow: [PermissionFlagsBits.SendMessages] }];
  const staffOnly = [{ id: everyone, deny: [PermissionFlagsBits.ViewChannel] }, { id: guild.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }, ...(staffRole ? [{ id: staffRole, allow: [PermissionFlagsBits.ViewChannel] }] : [])];
  const cat = await guild.channels.create({ name: "Audest", type: ChannelType.GuildCategory });
  const text = (name: string, perms?: typeof readOnly, type: ChannelType.GuildText | ChannelType.GuildAnnouncement = ChannelType.GuildText) =>
    guild.channels.create({ name, type, parent: cat.id, permissionOverwrites: perms });
  // 공지는 뉴스 채널로 (커뮤니티 서버가 아니면 일반 채널)
  const announce = await text("📢공지", readOnly, ChannelType.GuildAnnouncement).catch(() => text("📢공지", readOnly));
  const guide = await text("📖안내", readOnly);
  const ask = await text("💬질문");
  const status = await text("🟢상태", readOnly);
  const show = await text("🎨자랑");
  // 고객 전용: 서버를 쓰는 사람에게 자동으로 "고객" 역할을 준다
  let customerRole = await cfg("customerRoleId");
  if (!customerRole || !guild.roles.cache.has(customerRole)) customerRole = (await guild.roles.create({ name: "고객", reason: "고객 전용 채널" })).id;
  const lounge = await text("💎고객-라운지", [{ id: everyone, deny: [PermissionFlagsBits.ViewChannel] }, { id: customerRole, allow: [PermissionFlagsBits.ViewChannel] }, { id: guild.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }] as never);
  const ticketCat = await guild.channels.create({ name: "문의", type: ChannelType.GuildCategory });
  const staffCat = await guild.channels.create({ name: "운영진", type: ChannelType.GuildCategory, permissionOverwrites: staffOnly });
  const logs = await guild.channels.create({ name: "운영-로그", type: ChannelType.GuildText, parent: staffCat.id, permissionOverwrites: staffOnly });

  const set: Record<string, string> = {
    announceChannelId: announce.id, guideChannelId: guide.id, askChannelId: ask.id, welcomeChannelId: ask.id,
    nodePanelChannelId: status.id, statsChannelId: status.id, ticketCategoryId: ticketCat.id, showcaseChannelId: show.id, customerRoleId: customerRole, loungeChannelId: lounge.id,
    ...Object.fromEntries(LOG_KEYS.map((k) => [k, logs.id])),
  };
  for (const [k, v] of Object.entries(set)) await setCfg(k, v);
  // 패널은 새 채널에 다시 올린다. 규칙 · 링크는 안내 패널 안으로
  await db.delete(t.discordConfig).where(inKeys(["guideMessageId", "nodePanelMessageId", "statsMessageId", "linktreeChannelId", "linktreeMessageId", "rulesChannelId", "rulesMessageId"]));
  await guidePanel(guild.client).catch(() => undefined);

  let removed = 0;
  if (removeOld) {
    const keep = new Set(Object.values(set)), parents = new Set<string>();
    for (const id of old) {
      if (keep.has(id)) continue;
      const ch = await guild.channels.fetch(id).catch(() => null);
      if (!ch) continue;
      if (ch.parentId) parents.add(ch.parentId);
      if (await ch.delete("채널 단순화").then(() => true).catch(() => false)) removed++;
    }
    // 비어 버린 예전 분류도 치운다
    for (const id of parents) {
      const c = await guild.channels.fetch(id).catch(() => null);
      if (c?.type === ChannelType.GuildCategory && !guild.channels.cache.some((x) => x.parentId === id)) await c.delete("채널 단순화").catch(() => undefined);
    }
  }
  return card({
    title: "채널을 단순하게 바꿨어요",
    body: [
      `<#${announce.id}> 공지만 올라와요`,
      `<#${guide.id}> 시작하기 · 규칙 · 링크 · 문의 버튼이 한 곳에`,
      `<#${ask.id}> 글을 쓰면 AI 가 바로 답해요`,
      `<#${status.id}> 노드 상태와 통계`,
      `<#${show.id}> \`/자랑\` 으로 내 서버 · 프로젝트 공유`,
      `<#${lounge.id}> 서버를 쓰는 고객만 보여요`,
      `<#${logs.id}> 운영진만 보는 로그 하나`,
      removeOld ? `예전 채널 ${removed}개를 지웠어요.` : old.size ? `예전 채널 ${old.size}개는 그대로 뒀어요. 지우려면 \`/설정 단순화 예전채널지우기:True\`` : "",
    ].filter(Boolean).join("\n"),
    tone: "ok",
  });
}

const inKeys = (keys: string[]) => inArray(t.discordConfig.key, keys);
