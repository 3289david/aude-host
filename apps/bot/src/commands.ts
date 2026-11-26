import {
  SlashCommandBuilder, ButtonStyle, StringSelectMenuBuilder, ActionRowBuilder, PermissionFlagsBits, ChannelType,
  type ChatInputCommandInteraction, type AutocompleteInteraction, type TextChannel, type Guild,
} from "discord.js";
import { db, t, eq, and, ne, desc, inArray, gt, lte, or, isNull, asc } from "@aude/db";
import { ops, extendServer, getServerAccess, can, appUrl, logActivity, FREE_PERIOD_DAYS, PRODUCT_LINES } from "@aude/core";
import { panel, linkBtn, btn, linkedUser, isStaff, setCfg } from "./util";
import { ticketPanel } from "./tickets";
import { summarize } from "./moderation";
import { nodePanel, statsPanel, linktreePanel, rulesPanel } from "./panels";

const serverOpt = (b: SlashCommandBuilder) => b.addStringOption((o) => o.setName("서버").setDescription("서버").setRequired(true).setAutocomplete(true));

export const COMMANDS = [
  new SlashCommandBuilder().setName("도움말").setDescription("명령어 안내"),
  new SlashCommandBuilder().setName("요금제").setDescription("호스팅 요금제 보기"),
  new SlashCommandBuilder().setName("이벤트").setDescription("진행 중인 이벤트"),
  new SlashCommandBuilder().setName("문의").setDescription("문의 채널 열기 안내"),
  new SlashCommandBuilder().setName("연동").setDescription("웹 계정과 디스코드 연동"),
  new SlashCommandBuilder().setName("휴대폰인증").setDescription("휴대폰 본인인증 안내"),
  new SlashCommandBuilder().setName("서버목록").setDescription("내 서버 목록"),
  serverOpt(new SlashCommandBuilder().setName("서버상태").setDescription("서버 상태")),
  serverOpt(new SlashCommandBuilder().setName("서버시작").setDescription("서버 시작")),
  serverOpt(new SlashCommandBuilder().setName("서버정지").setDescription("서버 정지")),
  serverOpt(new SlashCommandBuilder().setName("서버재시작").setDescription("서버 재시작")),
  serverOpt(new SlashCommandBuilder().setName("서버갱신").setDescription("무료 서버 갱신 / 유료 갱신 안내")),
  serverOpt(new SlashCommandBuilder().setName("서버관리").setDescription("웹 관리 페이지 열기")),
  new SlashCommandBuilder().setName("링크트리").setDescription("Aude Host 링크"),
  new SlashCommandBuilder().setName("규칙").setDescription("서버 규칙"),
  new SlashCommandBuilder().setName("포인트").setDescription("내 포인트"),
  new SlashCommandBuilder().setName("내정보").setDescription("내 계정 정보"),
  new SlashCommandBuilder().setName("알림설정").setDescription("서버 알림 DM 켜기/끄기").addBooleanOption((o) => o.setName("받기").setDescription("DM 알림 받기").setRequired(true)),
  new SlashCommandBuilder().setName("설문").setDescription("진행 중인 설문에 참여"),
  new SlashCommandBuilder().setName("투표").setDescription("간단한 투표 만들기").addStringOption((o) => o.setName("질문").setDescription("질문").setRequired(true)).addStringOption((o) => o.setName("선택지").setDescription("쉼표로 구분 (2~10개)").setRequired(true)).addIntegerOption((o) => o.setName("시간").setDescription("진행 시간(시간)").setMinValue(1).setMaxValue(168)),
  new SlashCommandBuilder().setName("요약").setDescription("이 채널의 최근 대화 AI 요약").addIntegerOption((o) => o.setName("개수").setDescription("메시지 수 (10~100)").setMinValue(10).setMaxValue(100)),
  new SlashCommandBuilder().setName("패널").setDescription("관리자: 패널 게시").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName("종류").setDescription("패널 종류").setRequired(true).addChoices(
      { name: "문의", value: "ticket" }, { name: "노드 상태", value: "node" }, { name: "통계", value: "stats" }, { name: "링크트리", value: "linktree" }, { name: "규칙", value: "rules" }, { name: "요금제", value: "plans" }, { name: "연동", value: "link" },
    )),
  new SlashCommandBuilder().setName("설정").setDescription("관리자: 봇 채널 자동 생성").setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) => s.setName("채널생성").setDescription("로그/문의/패널 채널을 만들고 설정에 저장"))
    .addSubcommand((s) => s.setName("설문게시").setDescription("진행 중인 설문을 이 채널에 게시")),
];

async function myServers(discordId: string) {
  const u = await linkedUser(discordId);
  if (!u) return { u: null, servers: [] as (typeof t.servers.$inferSelect)[] };
  const mem = await db.select({ id: t.serverMembers.serverId }).from(t.serverMembers).where(eq(t.serverMembers.userId, u.id));
  const servers = mem.length ? await db.select().from(t.servers).where(and(inArray(t.servers.id, mem.map((m) => m.id)), ne(t.servers.status, "DELETED"))) : [];
  return { u, servers };
}

export async function autocomplete(i: AutocompleteInteraction) {
  const q = i.options.getFocused().toLowerCase();
  const { servers } = await myServers(i.user.id);
  await i.respond(servers.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 25).map((s) => ({ name: `${s.name} (${s.status})`.slice(0, 100), value: s.id })));
}

const needLink = () => panel("연동이 필요합니다", "웹 계정과 디스코드를 연동하면 서버 관리, 포인트 적립을 쓸 수 있습니다.", [linkBtn("연동하기", "/api/auth/discord?next=/account")]);

export async function handleCommand(i: ChatInputCommandInteraction) {
  const name = i.commandName;
  const eph = { ephemeral: true };
  switch (name) {
    case "도움말":
      return i.reply({ ...panel("Aude Host 봇", ["**서버** /서버목록 /서버상태 /서버시작 /서버정지 /서버재시작 /서버갱신 /서버관리", "**계정** /연동 /내정보 /휴대폰인증 /알림설정", "**포인트** /포인트", "**기타** /요금제 /이벤트 /문의 /링크트리 /규칙 /설문 /투표 /요약"].join("\n"), [linkBtn("웹사이트", "/")]), ...eph });
    case "요금제": {
      const plans = await db.select().from(t.plans).where(eq(t.plans.active, true)).orderBy(asc(t.plans.sortOrder), asc(t.plans.priceKrw));
      const body = PRODUCT_LINES.map((l) => { const ps = plans.filter((p) => p.category === l.category); return ps.length ? `**${l.title}**\n${ps.map((p) => `- ${p.name}: ${p.isFree ? "무료(7일 갱신)" : `${p.priceKrw.toLocaleString()}원/30일`} · RAM ${p.memoryMb}MB`).join("\n")}` : ""; }).filter(Boolean).join("\n\n");
      return i.reply({ ...panel("요금제", body || "등록된 요금제가 없습니다.", [linkBtn("주문하기", "/order")]), ...eph });
    }
    case "이벤트": {
      const now = new Date();
      const ev = await db.select().from(t.events).where(and(eq(t.events.active, true), lte(t.events.startsAt, now), gt(t.events.endsAt, now)));
      return i.reply({ ...panel("진행 중인 이벤트", ev.map((e) => `**${e.title}** (~<t:${Math.floor(e.endsAt.getTime() / 1000)}:d>)\n${e.description}`).join("\n\n") || "진행 중인 이벤트가 없습니다."), ...eph });
    }
    case "문의": return i.reply({ ...panel("문의", "문의 채널의 '문의 열기' 버튼을 누르거나 웹 고객센터를 이용하세요.", [linkBtn("웹 고객센터", "/support")]), ...eph });
    case "연동": return i.reply({ ...panel("계정 연동", "아래 버튼으로 디스코드 로그인하면 웹 계정과 연동됩니다. 이미 웹 계정이 있다면 먼저 웹에 로그인한 상태에서 누르세요.", [linkBtn("연동하기", "/api/auth/discord?next=/account")]), ...eph });
    case "휴대폰인증": return i.reply({ ...panel("휴대폰 본인인증", "웹 계정 설정에서 본인인증을 진행하세요.", [linkBtn("본인인증", "/account")]), ...eph });
    case "링크트리": {
      const links = await db.select().from(t.linktreeLinks).orderBy(asc(t.linktreeLinks.sortOrder));
      return i.reply({ ...panel("링크", links.map((l) => `- [${l.label}](${l.url})`).join("\n") || "등록된 링크가 없습니다."), ...eph });
    }
    case "규칙": {
      const r = await db.query.discordConfig.findFirst({ where: eq(t.discordConfig.key, "rulesText") });
      return i.reply({ ...panel("규칙", r?.value ?? "등록된 규칙이 없습니다."), ...eph });
    }
    case "포인트": case "내정보": {
      const u = await linkedUser(i.user.id);
      if (!u) return i.reply({ ...needLink(), ...eph });
      if (name === "포인트") return i.reply({ ...panel("포인트", `보유 **${u.points.toLocaleString()} P**\n포인트는 웹에서 충전할 수 있어요.`, [linkBtn("충전하기", "/points")]), ...eph });
      const { servers } = await myServers(i.user.id);
      return i.reply({ ...panel("내 정보", `이름 ${u.name}\n이메일 인증 ${u.emailVerifiedAt ? "완료" : "미완료"} · 본인인증 ${u.phoneVerifiedAt ? "완료" : "미완료"}\n${u.points.toLocaleString()} P\n서버 ${servers.length}개`, [linkBtn("계정 설정", "/account")]), ...eph });
    }
    case "알림설정": {
      const u = await linkedUser(i.user.id);
      if (!u) return i.reply({ ...needLink(), ...eph });
      const on = i.options.getBoolean("받기", true);
      await db.update(t.users).set({ discordNotify: on }).where(eq(t.users.id, u.id));
      return i.reply({ content: on ? "서버 알림 DM 을 받습니다." : "서버 알림 DM 을 끕니다.", ...eph });
    }
    case "서버목록": {
      const { u, servers } = await myServers(i.user.id);
      if (!u) return i.reply({ ...needLink(), ...eph });
      return i.reply({ ...panel("내 서버", servers.map((s) => `- **${s.name}** · ${s.status} · 만료 <t:${Math.floor(s.expiresAt.getTime() / 1000)}:R>`).join("\n") || "서버가 없습니다.", [linkBtn("대시보드", "/dashboard")]), ...eph });
    }
    case "서버상태": case "서버시작": case "서버정지": case "서버재시작": case "서버갱신": case "서버관리": {
      const u = await linkedUser(i.user.id);
      if (!u) return i.reply({ ...needLink(), ...eph });
      const access = await getServerAccess(i.options.getString("서버", true), u);
      if (!access) return i.reply({ content: "서버를 찾을 수 없습니다.", ...eph });
      const s = access.server;
      if (name === "서버관리") return i.reply({ ...panel(s.name, "웹 관리 페이지에서 콘솔, 파일, 백업 등을 관리하세요.", [linkBtn("열기", `/servers/${s.id}`)]), ...eph });
      if (name === "서버상태") {
        await i.deferReply(eph);
        const r = await ops.resources(s).catch(() => null);
        return i.editReply(panel(s.name, r ? `상태 **${r.state}**\nCPU ${r.cpuPercent.toFixed(0)}% · RAM ${Math.round(r.memoryMb)}/${r.memoryLimitMb}MB · 디스크 ${Math.round(r.diskMb)}/${r.diskLimitMb}MB\n만료 <t:${Math.floor(s.expiresAt.getTime() / 1000)}:R>` : "노드에 연결할 수 없습니다.", [btn(`srv:start:${s.id}`, "시작", ButtonStyle.Success), btn(`srv:restart:${s.id}`, "재시작"), btn(`srv:stop:${s.id}`, "정지", ButtonStyle.Danger), linkBtn("관리", `/servers/${s.id}`)]));
      }
      if (name === "서버갱신") {
        if (!can(access.role, "billing")) return i.reply({ content: "권한이 없습니다.", ...eph });
        const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, s.planId) });
        if (!plan?.isFree) return i.reply({ ...panel("유료 서버 갱신", "웹에서 결제 후 갱신됩니다.", [linkBtn("갱신하기", `/servers/${s.id}`)]), ...eph });
        if (s.expiresAt.getTime() - Date.now() > 2 * 86400_000) return i.reply({ content: `무료 갱신은 만료 2일 전부터 가능합니다. 만료 <t:${Math.floor(s.expiresAt.getTime() / 1000)}:R>`, ...eph });
        await extendServer(s.id, FREE_PERIOD_DAYS, u.id, "discord-free-renew");
        return i.reply({ content: `${s.name} 을(를) ${FREE_PERIOD_DAYS}일 연장했습니다.`, ...eph });
      }
      return power(i, s.id, ({ 서버시작: "start", 서버정지: "stop", 서버재시작: "restart" } as const)[name], u.id);
    }
    case "설문": {
      const now = new Date();
      const sv = await db.select().from(t.surveys).where(and(eq(t.surveys.active, true), or(isNull(t.surveys.closesAt), gt(t.surveys.closesAt, now)))).limit(5);
      if (!sv.length) return i.reply({ content: "진행 중인 설문이 없습니다.", ...eph });
      return i.reply({ components: sv.map((s) => surveyRow(s)), content: sv.map((s) => `**${s.title}** ${s.question}`).join("\n"), ...eph });
    }
    case "투표": {
      const opts = i.options.getString("선택지", true).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
      if (opts.length < 2) return i.reply({ content: "선택지를 2개 이상 입력하세요.", ...eph });
      await i.reply({ poll: { question: { text: i.options.getString("질문", true).slice(0, 300) }, answers: opts.map((o) => ({ text: o.slice(0, 55) })), duration: i.options.getInteger("시간") ?? 24, allowMultiselect: false } });
      return;
    }
    case "요약": {
      await i.deferReply(eph);
      return i.editReply((await summarize(i.channel as TextChannel, i.options.getInteger("개수") ?? 50)).slice(0, 1900));
    }
    case "패널": {
      if (!(await isStaff(i.guild?.members.cache.get(i.user.id)))) return i.reply({ content: "권한이 없습니다.", ...eph });
      const kind = i.options.getString("종류", true);
      const ch = i.channel as TextChannel;
      if (kind === "ticket") await ch.send(ticketPanel());
      else if (kind === "link") await ch.send(panel("계정 연동", "웹 계정과 연동하고 포인트 적립, 서버 관리 기능을 사용하세요.", [linkBtn("연동하기", "/api/auth/discord?next=/account"), linkBtn("웹사이트", "/")]));
      else if (kind === "plans") await ch.send(panel("Aude Host 호스팅", PRODUCT_LINES.map((l) => `**${l.title}** - ${l.tagline}`).join("\n"), [linkBtn("요금제 보기", "/#plans"), linkBtn("주문하기", "/order")]));
      else {
        const keyMap: Record<string, [string, string, (c: typeof i.client) => Promise<void>]> = { node: ["nodePanelChannelId", "nodePanelMessageId", nodePanel], stats: ["statsChannelId", "statsMessageId", statsPanel], linktree: ["linktreeChannelId", "linktreeMessageId", linktreePanel], rules: ["rulesChannelId", "rulesMessageId", rulesPanel] };
        const [chKey, msgKey, fn] = keyMap[kind]!;
        await setCfg(chKey, ch.id);
        await db.delete(t.discordConfig).where(eq(t.discordConfig.key, msgKey));
        await fn(i.client);
      }
      return i.reply({ content: "패널을 게시했습니다. (자동 갱신 패널은 이 채널로 설정됨)", ...eph });
    }
    case "설정": {
      const sub = i.options.getSubcommand();
      if (sub === "설문게시") {
        const sv = await db.select().from(t.surveys).where(eq(t.surveys.active, true)).limit(5);
        for (const s of sv) {
          const m = await (i.channel as TextChannel).send({ content: `**${s.title}**\n${s.question}`, components: [surveyRow(s)] });
          await db.update(t.surveys).set({ channelId: i.channelId, messageId: m.id }).where(eq(t.surveys.id, s.id));
        }
        return i.reply({ content: `${sv.length}개 설문을 게시했습니다.`, ...eph });
      }
      await i.deferReply(eph);
      return i.editReply(await provisionChannels(i.guild!));
    }
  }
}

function surveyRow(s: typeof t.surveys.$inferSelect) {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(`survey:${s.id}`).setPlaceholder(s.title.slice(0, 100)).setMinValues(1).setMaxValues(s.multi ? s.options.length : 1)
      .addOptions(s.options.slice(0, 25).map((o, n) => ({ label: o.slice(0, 100), value: String(n) }))),
  );
}

export async function power(i: ChatInputCommandInteraction | import("discord.js").ButtonInteraction, serverId: string, action: "start" | "stop" | "restart", userId?: string) {
  const u = userId ? { id: userId } : await linkedUser(i.user.id);
  const user = u ? await db.query.users.findFirst({ where: eq(t.users.id, u.id) }) : null;
  const access = user ? await getServerAccess(serverId, user) : null;
  if (!user || !access || !can(access.role, "power")) return i.reply({ content: "권한이 없습니다.", ephemeral: true });
  if (access.server.status !== "ACTIVE") return i.reply({ content: "활성 상태의 서버가 아닙니다.", ephemeral: true });
  await ops.power(access.server, action);
  await logActivity({ serverId, userId: user.id, action: `power.${action}`, meta: { via: "discord" } });
  return i.reply({ content: `${access.server.name}: ${action} 요청을 보냈습니다.`, ephemeral: true });
}

/** 채널 자동 프로비저닝 */
async function provisionChannels(guild: Guild): Promise<string> {
  const cat = await guild.channels.create({ name: "Aude Host", type: ChannelType.GuildCategory });
  const staffOnly = [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }];
  const make = (n: string, priv = false) => guild.channels.create({ name: n, type: ChannelType.GuildText, parent: cat.id, permissionOverwrites: priv ? staffOnly : undefined });
  const ticketCat = await guild.channels.create({ name: "문의", type: ChannelType.GuildCategory });
  const created: Record<string, string> = {
    ticketCategoryId: ticketCat.id,
    nodePanelChannelId: (await make("노드-상태")).id,
    statsChannelId: (await make("통계")).id,
    linktreeChannelId: (await make("링크")).id,
    rulesChannelId: (await make("규칙")).id,
    serverLogChannelId: (await make("서버-로그", true)).id,
    paymentLogChannelId: (await make("결제-로그", true)).id,
    errorLogChannelId: (await make("오류-로그", true)).id,
    adminLogChannelId: (await make("관리-로그", true)).id,
    modLogChannelId: (await make("모더레이션-로그", true)).id,
    crashWatchChannelId: (await make("크래시-감시", true)).id,
  };
  const lobby = await guild.channels.create({ name: "➕ 음성방 만들기", type: ChannelType.GuildVoice, parent: cat.id });
  created.tempVoiceLobbyId = lobby.id;
  for (const [k, v] of Object.entries(created)) await setCfg(k, v);
  const tch = (await guild.channels.fetch(created.nodePanelChannelId!)) as TextChannel;
  void tch;
  return `채널 ${Object.keys(created).length}개를 만들고 설정에 저장했습니다. 문의 패널은 원하는 채널에서 /패널 문의 로 게시하세요.\n${appUrl("/admin")} 의 디스코드 설정에서 확인할 수 있습니다.`;
}
