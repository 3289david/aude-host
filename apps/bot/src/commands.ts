import {
  SlashCommandBuilder, ButtonStyle, StringSelectMenuBuilder, ActionRowBuilder, PermissionFlagsBits, ChannelType,
  type ChatInputCommandInteraction, type AutocompleteInteraction, type ButtonInteraction, type TextChannel, type MessageActionRowComponentBuilder,
} from "discord.js";
import { db, t, eq, and, ne, inArray, gt, lte, or, isNull, asc } from "@aude/db";
import { ops, extendServer, getServerAccess, can, appUrl, logActivity, FREE_PERIOD_DAYS, onlinePlayers, serversFor } from "@aude/core";
import { tiersFor } from "@aude/core/tiers";
import { card, note, eph, linkBtn, btn, linkedUser, isStaff, setCfg, voxel, kindImg, KIND_NAME, STATE_KO, ago, date, type V2 } from "./util";
import { ticketPanel } from "./tickets";
import { summarize } from "./moderation";
import { nodePanel, statsPanel, linktreePanel, rulesPanel } from "./panels";
import { handleGuildCommand, serverFor } from "./guilds";
import { gate, runCommand, showLogs, makeBackup, findProblem } from "./manage";
import { handleHelpdesk, guideAutocomplete, guidePanel, simplifyChannels } from "./helpdesk";
import { handleCustomer, renewCard, REQUEST_KINDS } from "./customer";
import { handleCommunity, startGiveaway } from "./community";
import { handleAdmin } from "./admin";

/** 서버 고르기. 이 디스코드에 서버가 하나만 이어져 있으면 생략해도 돼요 */
const serverOpt = (b: SlashCommandBuilder) => b.addStringOption((o) => o.setName("서버").setDescription("서버 (이 디스코드에 하나만 이어져 있으면 생략)").setRequired(false).setAutocomplete(true));

const req = (b: SlashCommandBuilder) => b.addStringOption((o) => o.setName("서버").setDescription("서버").setRequired(true).setAutocomplete(true));
const KINDS = [{ name: "마인크래프트", value: "MINECRAFT" }, { name: "디스코드 봇", value: "DISCORD_BOT" }, { name: "앱 · 웹사이트", value: "APP" }, { name: "데이터베이스", value: "DATABASE" }];

export const GLOBAL_COMMANDS = [
  new SlashCommandBuilder().setName("도움말").setDescription("명령어 안내"),
  new SlashCommandBuilder().setName("물어보기").setDescription("궁금한 것을 물어보면 AI 가 바로 답해요").addStringOption((o) => o.setName("질문").setDescription("예: 무료 서버는 어떻게 만들어요?").setRequired(true).setMaxLength(1500)),
  new SlashCommandBuilder().setName("상담").setDescription("어떤 서버가 맞는지 AI 가 골라 줘요").addStringOption((o) => o.setName("내용").setDescription("예: 친구 10명이랑 모드 마크 하고 싶어요").setRequired(true).setMaxLength(1000)),
  new SlashCommandBuilder().setName("가이드").setDescription("사용 가이드 찾기").addStringOption((o) => o.setName("주제").setDescription("찾을 내용").setAutocomplete(true)),
  new SlashCommandBuilder().setName("ai").setDescription("결제 · 서버 · 도메인 · 설정, 말만 하면 AI 가 다 해요").addStringOption((o) => o.setName("할말").setDescription("예: 4GB 마크 서버 하나 사 줘").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder().setName("서버만들기").setDescription("무료 서버 만들기").addStringOption((o) => o.setName("종류").setDescription("서버 종류").setRequired(true).addChoices(...KINDS)).addStringOption((o) => o.setName("이름").setDescription("서버 이름").setMaxLength(60)),
  req(new SlashCommandBuilder().setName("서버삭제").setDescription("서버 지우기 (되돌릴 수 없어요)")),
  req(new SlashCommandBuilder().setName("주소").setDescription("접속 주소 · IP 보기")),
  req(new SlashCommandBuilder().setName("비밀번호").setDescription("SFTP · SSH 비밀번호 새로 만들기")),
  req(new SlashCommandBuilder().setName("재설치").setDescription("서버 다시 설치")),
  req(new SlashCommandBuilder().setName("백업관리").setDescription("백업 되돌리기 · 받기")),
  req(new SlashCommandBuilder().setName("사용량").setDescription("오늘 CPU · RAM · 저장공간 사용량")),
  req(new SlashCommandBuilder().setName("리포트").setDescription("최근 30일 성능 리포트 · 업그레이드 추천")),
  req(new SlashCommandBuilder().setName("장애이력").setDescription("최근 30일 장애 기록")),
  req(new SlashCommandBuilder().setName("자동복구").setDescription("갑자기 꺼지면 자동으로 다시 켜기")).addBooleanOption((o) => o.setName("켜기").setDescription("켜기 / 끄기").setRequired(true)),
  req(new SlashCommandBuilder().setName("자동백업").setDescription("하루 한 번 자동 백업")).addBooleanOption((o) => o.setName("켜기").setDescription("켜기 / 끄기").setRequired(true)),
  new SlashCommandBuilder().setName("결제내역").setDescription("최근 결제 내역"),
  new SlashCommandBuilder().setName("문의내역").setDescription("내 문의 진행 상황"),
  new SlashCommandBuilder().setName("신청").setDescription("이전 · 업그레이드 · 환불 · 삭제 · 장애 신고 · 기술 지원")
    .addStringOption((o) => o.setName("종류").setDescription("무엇을 신청할까요").setRequired(true).addChoices(...Object.entries(REQUEST_KINDS).map(([value, name]) => ({ name, value }))))
    .addStringOption((o) => o.setName("서버").setDescription("관련 서버 (있으면)").setAutocomplete(true)),
  new SlashCommandBuilder().setName("출석").setDescription("하루 한 번 출석하고 활동 점수 받기"),
  new SlashCommandBuilder().setName("활동").setDescription("내 활동 점수 · 할인 쿠폰으로 바꾸기"),
  new SlashCommandBuilder().setName("공지구독").setDescription("공지 알림 받기 / 끄기"),
  new SlashCommandBuilder().setName("자랑").setDescription("내 서버 · 프로젝트 자랑하기"),
  new SlashCommandBuilder().setName("추천").setDescription("친구 추천 링크"),
  new SlashCommandBuilder().setName("요금제").setDescription("가격 보기"),
  new SlashCommandBuilder().setName("이벤트").setDescription("진행 중인 이벤트"),
  new SlashCommandBuilder().setName("문의").setDescription("문의하는 방법"),
  new SlashCommandBuilder().setName("연동").setDescription("웹 계정과 디스코드 연동"),
  new SlashCommandBuilder().setName("휴대폰인증").setDescription("휴대폰 본인인증 안내"),
  new SlashCommandBuilder().setName("서버목록").setDescription("내 서버 목록"),
  serverOpt(new SlashCommandBuilder().setName("서버상태").setDescription("서버 상태 · 전원")),
  serverOpt(new SlashCommandBuilder().setName("서버시작").setDescription("서버 켜기")),
  serverOpt(new SlashCommandBuilder().setName("서버정지").setDescription("서버 끄기")),
  serverOpt(new SlashCommandBuilder().setName("서버재시작").setDescription("서버 재시작")),
  serverOpt(new SlashCommandBuilder().setName("서버갱신").setDescription("서버 기간 늘리기 (무료 · 포인트)")),
  serverOpt(new SlashCommandBuilder().setName("서버관리").setDescription("웹 관리 페이지 열기")),
  serverOpt(new SlashCommandBuilder().setName("콘솔").setDescription("콘솔에 명령 보내기").addStringOption((o) => o.setName("명령").setDescription("보낼 명령 (예: say 안녕하세요)").setRequired(true).setMaxLength(500)) as SlashCommandBuilder),
  serverOpt(new SlashCommandBuilder().setName("로그").setDescription("최근 콘솔 로그 보기")),
  serverOpt(new SlashCommandBuilder().setName("백업").setDescription("지금 백업 만들기")),
  serverOpt(new SlashCommandBuilder().setName("문제찾기").setDescription("AI 가 로그를 읽고 무엇이 문제인지 알려 줘요")),
  serverOpt(new SlashCommandBuilder().setName("접속자").setDescription("지금 접속한 플레이어 (마크)")),
  new SlashCommandBuilder().setName("링크트리").setDescription("Audest 링크"),
  new SlashCommandBuilder().setName("규칙").setDescription("서버 규칙"),
  new SlashCommandBuilder().setName("포인트").setDescription("내 포인트"),
  new SlashCommandBuilder().setName("내정보").setDescription("내 계정 정보"),
  new SlashCommandBuilder().setName("알림설정").setDescription("서버 알림 DM 켜기/끄기").addBooleanOption((o) => o.setName("받기").setDescription("DM 알림 받기").setRequired(true)),
  new SlashCommandBuilder().setName("설문").setDescription("진행 중인 설문에 참여"),
  new SlashCommandBuilder().setName("투표").setDescription("간단한 투표 만들기").addStringOption((o) => o.setName("질문").setDescription("질문").setRequired(true)).addStringOption((o) => o.setName("선택지").setDescription("쉼표로 구분 (2~10개)").setRequired(true)).addIntegerOption((o) => o.setName("시간").setDescription("진행 시간(시간)").setMinValue(1).setMaxValue(168)),
  new SlashCommandBuilder().setName("요약").setDescription("이 채널의 최근 대화 요약").addIntegerOption((o) => o.setName("개수").setDescription("메시지 수 (10~100)").setMinValue(10).setMaxValue(100)),
  // 내 디스코드 서버에서 쓰는 명령
  new SlashCommandBuilder().setName("초대").setDescription("봇을 내 디스코드 서버에 초대하기"),
  serverOpt(new SlashCommandBuilder().setName("연결").setDescription("관리자: 이 디스코드에 내 서버를 잇고 상태 패널 올리기").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)),
  serverOpt(new SlashCommandBuilder().setName("연결해제").setDescription("관리자: 이 디스코드와 서버 연결 끊기").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)),
  serverOpt(new SlashCommandBuilder().setName("채팅연동").setDescription("관리자: 인게임 채팅을 이 채널과 잇기").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild))
    .addChannelOption((o) => o.setName("채널").setDescription("이을 채널 (안 고르면 지금 채널)").addChannelTypes(ChannelType.GuildText))
    .addBooleanOption((o) => o.setName("끄기").setDescription("연동 끄기")),
  serverOpt(new SlashCommandBuilder().setName("op역할").setDescription("관리자: 이 역할이 있는 사람만 마크 OP").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild))
    .addRoleOption((o) => o.setName("역할").setDescription("OP 를 줄 역할 (안 고르면 끄기)")),
  new SlashCommandBuilder().setName("닉네임").setDescription("내 마크 닉네임 정하기 (OP · 채팅 연동용)").addStringOption((o) => o.setName("이름").setDescription("마인크래프트 닉네임").setRequired(true).setMaxLength(16)),
  serverOpt(new SlashCommandBuilder().setName("화이트리스트링크").setDescription("닉네임만 넣으면 등록되는 링크")),
  serverOpt(new SlashCommandBuilder().setName("지도").setDescription("실시간 월드 지도 링크")),
];

/** Audest 공식 디스코드에서만 */
export const HOME_COMMANDS = [
  new SlashCommandBuilder().setName("패널").setDescription("관리자: 패널 게시").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName("종류").setDescription("패널 종류").setRequired(true).addChoices(
      { name: "문의", value: "ticket" }, { name: "노드 상태", value: "node" }, { name: "통계", value: "stats" }, { name: "링크트리", value: "linktree" },
      { name: "규칙", value: "rules" }, { name: "요금제", value: "plans" }, { name: "연동", value: "link" }, { name: "환영", value: "welcome" }, { name: "안내", value: "guide" },
    )),
  new SlashCommandBuilder().setName("공지").setDescription("운영진: 공지 채널에 공지 올리기").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName("알림").setDescription("멤버에게 알림 보내기").addChoices({ name: "알림 없음", value: "none" }, { name: "공지 구독한 사람", value: "role" }, { name: "@here (접속한 사람)", value: "here" }, { name: "@everyone (모두)", value: "everyone" })),
  new SlashCommandBuilder().setName("경품").setDescription("운영진: 경품 추첨 올리기").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName("상품").setDescription("예: 마크 서버 30일").setRequired(true)).addIntegerOption((o) => o.setName("시간").setDescription("몇 시간 뒤 추첨").setMinValue(1).setMaxValue(336)).addIntegerOption((o) => o.setName("인원").setDescription("당첨 인원").setMinValue(1).setMaxValue(20)),
  new SlashCommandBuilder().setName("고객").setDescription("운영진: 회원 조회").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).addStringOption((o) => o.setName("누구").setDescription("이메일 · 디스코드 멘션 · 회원 ID").setRequired(true)),
  new SlashCommandBuilder().setName("관리").setDescription("운영진: 서버 원격 제어 · 정지 · 해제").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName("서버").setDescription("서버 ID (앞 8자리도 돼요)").setRequired(true))
    .addStringOption((o) => o.setName("동작").setDescription("할 일").setRequired(true).addChoices({ name: "상태", value: "status" }, { name: "켜기", value: "start" }, { name: "끄기", value: "stop" }, { name: "재시작", value: "restart" }, { name: "강제 종료", value: "kill" }, { name: "정지", value: "suspend" }, { name: "정지 해제", value: "unsuspend" }))
    .addStringOption((o) => o.setName("이유").setDescription("정지 이유 (고객에게 DM 으로 가요)")),
  new SlashCommandBuilder().setName("전체상태").setDescription("운영진: 전체 서버 · 노드 · 결제 · 이상 사용").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("쿠폰발급").setDescription("운영진: 할인 쿠폰 만들기").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addIntegerOption((o) => o.setName("할인").setDescription("할인율 (%)").setRequired(true).setMinValue(1).setMaxValue(100)).addIntegerOption((o) => o.setName("일수").setDescription("쓸 수 있는 날 (기본 30)").setMinValue(1).setMaxValue(365))
    .addStringOption((o) => o.setName("누구").setDescription("한 사람에게만 (이메일 · 멘션)")).addIntegerOption((o) => o.setName("횟수").setDescription("여러 명이 쓸 수 있는 횟수").setMinValue(1).setMaxValue(10000)),
  new SlashCommandBuilder().setName("장애알림").setDescription("운영진: 장애 공지 + 영향받는 고객에게 DM").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((o) => o.setName("내용").setDescription("무슨 일인지").setRequired(true).setMaxLength(1500)).addStringOption((o) => o.setName("노드").setDescription("영향받는 노드 이름")).addBooleanOption((o) => o.setName("복구").setDescription("해결됐다는 알림")),
  new SlashCommandBuilder().setName("감사로그").setDescription("운영진: 최근 관리자 작업").setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("설정").setDescription("관리자: 봇 채널 자동 생성").setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) => s.setName("단순화").setDescription("공지 · 안내 · 질문 · 상태 채널만 남기고, 로그는 하나로").addBooleanOption((o) => o.setName("예전채널지우기").setDescription("봇이 예전에 만든 채널을 지워요")))
    .addSubcommand((s) => s.setName("설문게시").setDescription("진행 중인 설문을 이 채널에 게시")),
];

async function myServers(discordId: string) {
  const u = await linkedUser(discordId);
  if (!u) return { u: null, servers: [] as (typeof t.servers.$inferSelect)[] };
  const servers = await serversFor(u.id);
  return { u, servers };
}

export async function autocomplete(i: AutocompleteInteraction) {
  if (i.commandName === "가이드") return guideAutocomplete(i);
  const q = i.options.getFocused().toLowerCase();
  const { servers } = await myServers(i.user.id);
  const linked = i.guildId ? new Set((await db.select({ id: t.discordGuildLinks.serverId }).from(t.discordGuildLinks).where(eq(t.discordGuildLinks.guildId, i.guildId))).map((x) => x.id)) : new Set<string>();
  servers.sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)));
  await i.respond(servers.filter((s) => s.name.toLowerCase().includes(q)).slice(0, 25).map((s) => ({ name: `${s.name} · ${KIND_NAME[s.category] ?? s.category}`.slice(0, 100), value: s.id })));
}

const LINK = "/api/auth/discord?next=/account";
const needLink = () => card({ title: "먼저 연동해 주세요", body: "웹 계정과 연결하면 여기서 서버를 켜고 끄고, 포인트도 볼 수 있어요.", thumb: voxel("sites"), buttons: [linkBtn("연동하기", LINK)] });

/** 요금제 카드: 사이트와 같은 표에서 가격을 가져온다 */
export async function plansCard(): Promise<V2> {
  const free = await db.query.plans.findFirst({ where: and(eq(t.plans.isFree, true), eq(t.plans.active, true)) });
  const row = (line: string, ids: number[]) => tiersFor(line).filter((x) => ids.includes(x.memoryMb)).map((x) => `**${x.memoryMb < 1024 ? `${x.memoryMb}MB` : `${x.memoryMb / 1024}GB`}** ${x.priceKrw.toLocaleString()}원`).join(" · ");
  return card({
    title: "요금제",
    body: "30일 가격이에요. 트래픽은 무제한이고 자동으로 결제되지 않아요.",
    gallery: [voxel("minecraft"), voxel("discord-bot"), voxel("database"), voxel("apps")],
    items: [
      { text: `### 무료 서버\nRAM ${Math.round((free?.memoryMb ?? 4096) / 1024)}GB 마인크래프트 서버를 받을 수 있어요. 7일마다 버튼을 한 번 눌러 연장해요.`, thumb: voxel("minecraft") },
      { text: `### 마인크래프트\n${row("MINECRAFT", [2048, 4096, 8192, 16384])}`, thumb: voxel("minecraft") },
      { text: `### 봇 · 앱 · 웹사이트\n${row("DISCORD_BOT", [256, 512, 1024, 2048])}`, thumb: voxel("discord-bot") },
      { text: `### 데이터베이스\n${row("DATABASE", [512, 1024, 2048, 4096])}`, thumb: voxel("database") },
      { text: "모든 서버에 백업 10개와 공격 차단이 들어 있어요." },
    ],
    buttons: [linkBtn("무료로 시작", "/order?mode=free"), linkBtn("요금제 보기", "/pricing")],
  });
}

export const linkCard = () => card({
  title: "계정 연동",
  body: "웹 계정과 연결하면\n- 디스코드에서 서버를 켜고 끄고 콘솔 명령을 보낼 수 있어요\n- 로그를 보고 백업을 만들 수 있어요\n- 서버가 꺼지면 DM 으로 알림\n- 포인트 확인",
  thumb: voxel("sites"),
  buttons: [linkBtn("연동하기", LINK), linkBtn("웹사이트", "/")],
});

export const welcomeCard = () => card({
  title: "Audest에 오신 걸 환영해요",
  body: "마크 · 봇 · DB 서버를 몇 초 만에 만들 수 있어요.\n무료 서버로 먼저 시작해 보세요.",
  gallery: [voxel("minecraft")],
  buttons: [linkBtn("무료로 시작", "/order?mode=free"), linkBtn("계정 연동", LINK), linkBtn("요금제", "/order")],
});

export async function handleCommand(i: ChatInputCommandInteraction) {
  if (await handleGuildCommand(i)) return;
  if (await handleHelpdesk(i)) return;
  if (await handleCustomer(i)) return;
  if (await handleCommunity(i)) return;
  if (await handleAdmin(i)) return;
  if (i.commandName === "경품") return startGiveaway(i);
  const name = i.commandName;
  switch (name) {
    case "도움말":
      return i.reply(eph(card({
        title: "명령어",
        thumb: voxel("sites"),
        items: [
          { text: "### 궁금하면\n`/물어보기` `/상담` `/가이드` `/ai`" },
          { text: "### 서버 더\n`/서버만들기` `/주소` `/비밀번호` `/백업관리` `/사용량` `/리포트` `/장애이력` `/자동복구` `/자동백업` `/재설치` `/서버삭제`" },
          { text: "### 결제 · 문의\n`/결제내역` `/신청` `/문의내역`" },
          { text: "### 커뮤니티\n`/출석` `/활동` `/공지구독` `/자랑` `/추천`" },
          { text: "### 서버\n`/서버목록` `/서버상태` `/접속자` `/서버시작` `/서버정지` `/서버재시작` `/서버갱신` `/서버관리`" },
          { text: "### 관리\n`/콘솔` `/로그` `/백업` `/문제찾기`\n-# 결과는 나에게만 보여요." },
          { text: "### 내 디스코드에서\n`/초대` `/연결` `/채팅연동` `/op역할` `/닉네임` `/화이트리스트링크` `/지도`" },
          { text: "### 계정\n`/연동` `/내정보` `/포인트` `/휴대폰인증` `/알림설정`" },
          { text: "### 그 밖에\n`/요금제` `/이벤트` `/문의` `/링크트리` `/규칙` `/설문` `/투표` `/요약`" },
        ],
        buttons: [linkBtn("웹사이트", "/")],
      })));
    case "요금제":
      return i.reply(eph(await plansCard()));
    case "이벤트": {
      const now = new Date();
      const ev = await db.select().from(t.events).where(and(eq(t.events.active, true), lte(t.events.startsAt, now), gt(t.events.endsAt, now)));
      if (!ev.length) return i.reply(eph(note("지금 진행 중인 이벤트가 없어요.")));
      return i.reply(eph(card({ title: "진행 중인 이벤트", items: ev.map((e) => ({ text: `### ${e.title}\n${e.description}\n-# ${ago(e.endsAt)} 끝나요` })) })));
    }
    case "문의":
      return i.reply(eph(card({ title: "문의하기", body: "문의 채널의 **문의 열기** 버튼을 누르거나, 웹 고객지원을 이용해 주세요.", thumb: voxel("sites"), buttons: [linkBtn("웹 고객지원", "/support")] })));
    case "연동":
      return i.reply(eph(linkCard()));
    case "휴대폰인증":
      return i.reply(eph(card({ title: "휴대폰 본인인증", body: "웹 계정 설정에서 할 수 있어요.", buttons: [linkBtn("본인인증 하기", "/account")] })));
    case "링크트리": {
      const links = await db.select().from(t.linktreeLinks).orderBy(asc(t.linktreeLinks.sortOrder));
      if (!links.length) return i.reply(eph(note("등록된 링크가 없어요.")));
      return i.reply(eph(card({ title: "Audest 링크", items: links.slice(0, 10).map((l) => ({ text: `**${l.label}**`, button: linkBtn("열기", l.url) })) })));
    }
    case "규칙": {
      const r = await db.query.discordConfig.findFirst({ where: eq(t.discordConfig.key, "rulesText") });
      return i.reply(eph(r?.value ? card({ title: "서버 규칙", body: r.value.slice(0, 3800) }) : note("등록된 규칙이 없어요.")));
    }
    case "포인트": case "내정보": {
      const u = await linkedUser(i.user.id);
      if (!u) return i.reply(eph(needLink()));
      if (name === "포인트") return i.reply(eph(card({ title: `${u.points.toLocaleString()} P`, body: "보유 포인트예요.", thumb: voxel("sites"), buttons: [linkBtn("충전 · 내역", "/points")] })));
      const { servers } = await myServers(i.user.id);
      return i.reply(eph(card({
        title: u.name,
        thumb: i.user.displayAvatarURL({ size: 128 }),
        body: [`포인트 **${u.points.toLocaleString()} P**`, `서버 **${servers.length}개**`, `이메일 인증 ${u.emailVerifiedAt ? "✅" : "❌"} · 본인인증 ${u.phoneVerifiedAt ? "✅" : "❌"}`].join("\n"),
        buttons: [linkBtn("계정 설정", "/account"), linkBtn("대시보드", "/dashboard")],
      })));
    }
    case "알림설정": {
      const u = await linkedUser(i.user.id);
      if (!u) return i.reply(eph(needLink()));
      const on = i.options.getBoolean("받기", true);
      await db.update(t.users).set({ discordNotify: on }).where(eq(t.users.id, u.id));
      return i.reply(eph(note(on ? "✅ 서버 알림을 DM 으로 보내 드릴게요." : "🔕 서버 알림 DM 을 껐어요.", on ? "ok" : "brand")));
    }
    case "서버목록": {
      const { u, servers } = await myServers(i.user.id);
      if (!u) return i.reply(eph(needLink()));
      if (!servers.length) return i.reply(eph(card({ title: "아직 서버가 없어요", body: "무료 서버로 먼저 시작해 보세요.", thumb: voxel("minecraft"), buttons: [linkBtn("무료로 시작", "/order?mode=free")] })));
      return i.reply(eph(card({
        title: "내 서버",
        items: servers.slice(0, 10).map((s) => ({
          text: `### ${s.name}\n${KIND_NAME[s.category] ?? s.category} · ${STATE_KO[s.status] ?? s.status}\n-# ${ago(s.expiresAt)} 만료`,
          button: btn(`srv:open:${s.id}`, "관리"),
        })),
        buttons: [linkBtn("대시보드", "/dashboard")],
        footer: servers.length > 10 ? `외 ${servers.length - 10}개는 웹에서 볼 수 있어요` : undefined,
      })));
    }
    case "서버상태": case "서버시작": case "서버정지": case "서버재시작": case "서버갱신": case "서버관리": case "접속자": case "콘솔": case "로그": case "백업": case "문제찾기": {
      const u = await linkedUser(i.user.id);
      if (!u) return i.reply(eph(needLink()));
      const sid = await serverFor(i);
      if (!sid) return i.reply(eph(note("서버를 골라 주세요.", "warn")));
      if (name === "콘솔") return runCommand(i, sid, i.options.getString("명령", true));
      if (name === "로그") return showLogs(i, sid);
      if (name === "백업") return makeBackup(i, sid);
      if (name === "문제찾기") return findProblem(i, sid);
      const access = await getServerAccess(sid, u);
      if (!access) return i.reply(eph(note("서버를 찾을 수 없어요.", "bad")));
      const s = access.server;
      if (name === "서버관리") return i.reply(eph(card({ title: s.name, body: "파일과 자세한 설정은 웹에서 관리해요.", thumb: kindImg(s.category), buttons: [linkBtn("열기", `/servers/${s.id}`)] })));
      if (name === "접속자") {
        if (s.category !== "MINECRAFT") return i.reply(eph(note("마인크래프트 서버만 볼 수 있어요.", "warn")));
        await i.deferReply();
        const p = await onlinePlayers(s).catch(() => null);
        if (!p) return i.editReply(note("지금 서버에 닿지 않아요. 켜져 있는지 확인해 주세요.", "warn"));
        return i.editReply(card({
          title: `${s.name} · ${p.count}/${p.max}명`,
          body: p.count ? "" : "지금은 아무도 없어요.",
          thumb: kindImg(s.category),
          items: p.players.slice(0, 10).map((n) => ({ text: `**${n}**`, thumb: `https://mc-heads.net/avatar/${encodeURIComponent(n.replace(/^\./, ""))}/64` })),
          footer: p.players.length > 10 ? `외 ${p.players.length - 10}명` : undefined,
          tone: p.count ? "ok" : "brand",
        }));
      }
      if (name === "서버상태") {
        await i.deferReply(eph({ flags: 0 }));
        return i.editReply(await statusCard(s));
      }
      if (name === "서버갱신") {
        if (!can(access.role, "billing")) return i.reply(eph(note("연장할 권한이 없어요.", "bad")));
        return renewCard(i, s, u.id);
      }
      return power(i, s.id, ({ 서버시작: "start", 서버정지: "stop", 서버재시작: "restart" } as const)[name]);
    }
    case "설문": {
      const now = new Date();
      const sv = await db.select().from(t.surveys).where(and(eq(t.surveys.active, true), or(isNull(t.surveys.closesAt), gt(t.surveys.closesAt, now)))).limit(4);
      if (!sv.length) return i.reply(eph(note("진행 중인 설문이 없어요.")));
      return i.reply(eph(surveyCard(sv)));
    }
    case "투표": {
      const opts = i.options.getString("선택지", true).split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10);
      if (opts.length < 2) return i.reply(eph(note("선택지를 2개 이상 넣어 주세요.", "warn")));
      await i.reply({ poll: { question: { text: i.options.getString("질문", true).slice(0, 300) }, answers: opts.map((o) => ({ text: o.slice(0, 55) })), duration: i.options.getInteger("시간") ?? 24, allowMultiselect: false } });
      return;
    }
    case "요약": {
      await i.deferReply(eph({ flags: 0 }));
      const text = await summarize(i.channel as TextChannel, i.options.getInteger("개수") ?? 50);
      return i.editReply(card({ title: "최근 대화 요약", body: text.slice(0, 3500) }));
    }
    case "패널": {
      if (!(await isStaff(i.guild?.members.cache.get(i.user.id)))) return i.reply(eph(note("권한이 없어요.", "bad")));
      const kind = i.options.getString("종류", true);
      const ch = i.channel as TextChannel;
      if (kind === "ticket") await ch.send(ticketPanel());
      else if (kind === "link") await ch.send(linkCard());
      else if (kind === "plans") await ch.send(await plansCard());
      else if (kind === "welcome") { await setCfg("welcomeChannelId", ch.id); await ch.send(welcomeCard()); }
      else if (kind === "guide") { await setCfg("guideChannelId", ch.id); await db.delete(t.discordConfig).where(eq(t.discordConfig.key, "guideMessageId")); await guidePanel(i.client); }
      else {
        const keyMap: Record<string, [string, string, (c: typeof i.client) => Promise<void>]> = { node: ["nodePanelChannelId", "nodePanelMessageId", nodePanel], stats: ["statsChannelId", "statsMessageId", statsPanel], linktree: ["linktreeChannelId", "linktreeMessageId", linktreePanel], rules: ["rulesChannelId", "rulesMessageId", rulesPanel] };
        const [chKey, msgKey, fn] = keyMap[kind]!;
        await setCfg(chKey, ch.id);
        await db.delete(t.discordConfig).where(eq(t.discordConfig.key, msgKey));
        await fn(i.client);
      }
      return i.reply(eph(note(kind === "welcome" ? "✅ 게시했어요. 새로 들어오는 사람도 이 채널에서 환영할게요." : "✅ 게시했어요.", "ok")));
    }
    case "설정": {
      const sub = i.options.getSubcommand();
      if (sub === "설문게시") {
        const sv = await db.select().from(t.surveys).where(eq(t.surveys.active, true)).limit(4);
        if (!sv.length) return i.reply(eph(note("진행 중인 설문이 없어요.")));
        const m = await (i.channel as TextChannel).send(surveyCard(sv));
        for (const s of sv) await db.update(t.surveys).set({ channelId: i.channelId, messageId: m.id }).where(eq(t.surveys.id, s.id));
        return i.reply(eph(note(`✅ 설문 ${sv.length}개를 게시했어요.`, "ok")));
      }
      await i.deferReply(eph({ flags: 0 }));
      return i.editReply(await simplifyChannels(i.guild!, i.options.getBoolean("예전채널지우기") ?? false));
    }
  }
}

/** 서버 상태 카드: 상태 · 사용량 · 전원 버튼 */
export async function statusCard(s: typeof t.servers.$inferSelect): Promise<V2> {
  const r = await ops.resources(s).catch(() => null);
  const who = r?.state === "running" && s.category === "MINECRAFT" ? await onlinePlayers(s).catch(() => null) : null;
  const bar = (v: number, max: number) => { const n = max > 0 ? Math.round(Math.min(1, v / max) * 10) : 0; return "▰".repeat(n) + "▱".repeat(10 - n); };
  const body = r
    ? [`**${STATE_KO[r.state] ?? r.state}**${who ? ` · 👥 ${who.count}/${who.max}명` : ""}`, `CPU ${(r.cpuPercent / 100).toFixed(2)} vCPU 사용 중`, `RAM ${bar(r.memoryMb, r.memoryLimitMb)} ${Math.round(r.memoryMb)} / ${r.memoryLimitMb} MB`, `디스크 ${bar(r.diskMb, r.diskLimitMb)} ${(r.diskMb / 1024).toFixed(1)} / ${(r.diskLimitMb / 1024).toFixed(0)} GB`].join("\n")
    : "지금 서버에 닿지 않아요. 잠시 뒤 다시 확인해 주세요.";
  return card({
    title: s.name,
    body,
    thumb: kindImg(s.category),
    tone: !r ? "warn" : r.state === "running" ? "ok" : "brand",
    buttons: [btn(`srv:start:${s.id}`, "켜기", ButtonStyle.Success), btn(`srv:restart:${s.id}`, "재시작"), btn(`srv:stop:${s.id}`, "끄기", ButtonStyle.Danger), btn(`srv:refresh:${s.id}`, "새로고침"), linkBtn("웹에서 관리", `/servers/${s.id}`)],
    rows: [new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(btn(`srv:cmd:${s.id}`, "콘솔 명령", ButtonStyle.Primary), btn(`srv:logs:${s.id}`, "로그"), btn(`srv:backup:${s.id}`, "백업"), btn(`srv:why:${s.id}`, "문제 찾기"))],
    footer: `${KIND_NAME[s.category] ?? s.category} · ${date(s.expiresAt)} 까지`,
  });
}

function surveyCard(sv: (typeof t.surveys.$inferSelect)[]): V2 {
  return card({
    title: "설문",
    items: sv.map((s) => ({ text: `### ${s.title}\n${s.question}${s.closesAt ? `\n-# ${ago(s.closesAt)} 마감` : ""}` })),
    rows: sv.map((s) => new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new StringSelectMenuBuilder().setCustomId(`survey:${s.id}`).setPlaceholder(`${s.title} · 고르기`.slice(0, 100)).setMinValues(1).setMaxValues(s.multi ? Math.min(25, s.options.length) : 1)
        .addOptions(s.options.slice(0, 25).map((o, n) => ({ label: o.slice(0, 100), value: String(n) }))),
    )),
  });
}

const POWER_KO = { start: "켜는 중이에요", stop: "끄는 중이에요", restart: "다시 켜는 중이에요" } as const;

export async function power(i: ChatInputCommandInteraction | ButtonInteraction, serverId: string, action: "start" | "stop" | "restart") {
  const a = await gate(i, serverId, "power");
  if (!a) return;
  await i.deferReply(eph({ flags: 0 }));
  try {
    await ops.power(a.server, action);
    await logActivity({ serverId, userId: a.user.id, action: `power.${action}`, meta: { via: "discord" } });
    await i.editReply(note(`⚡ **${a.server.name}** ${POWER_KO[action]}.`, "ok"));
  } catch { await i.editReply(note("서버에 명령을 보내지 못했어요. 잠시 뒤 다시 해 주세요.", "bad")); }
}

/** 서버 목록의 "관리" 버튼: 상태와 버튼이 있는 카드를 연다 */
export async function openPanel(i: ButtonInteraction, serverId: string) {
  const u = await linkedUser(i.user.id);
  const access = u ? await getServerAccess(serverId, u) : null;
  if (!access) return i.reply(eph(note("서버를 찾을 수 없어요.", "bad")));
  await i.deferReply(eph({ flags: 0 }));
  await i.editReply(await statusCard(access.server));
}

/** 상태 카드의 새로고침 버튼: 같은 메시지를 새 상태로 바꾼다 */
export async function refreshStatus(i: ButtonInteraction, serverId: string) {
  const u = await linkedUser(i.user.id);
  const access = u ? await getServerAccess(serverId, u) : null;
  if (!access) return i.reply(eph(note("서버를 찾을 수 없어요.", "bad")));
  await i.deferUpdate();
  await i.editReply(await statusCard(access.server));
}
