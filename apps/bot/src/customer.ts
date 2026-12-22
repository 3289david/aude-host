// 디스코드 고객 명령: 주소 · 비밀번호 · 재설치 · 백업 복원/받기 · 사용량 · 리포트 · 장애 이력 · 자동 복구/백업
// · 결제 내역 · 문의 내역 · 신청(이전 · 업그레이드 · 환불 · 삭제 · 장애 · 기술지원) · 서버 만들기/삭제 · AI 로 말해서 관리
// 바꾸는 일은 버튼을 한 번 더 눌러야 하고, 결과는 나에게만 보인다.
import {
  ButtonStyle, ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder,
  type ChatInputCommandInteraction, type ButtonInteraction, type ModalSubmitInteraction, type MessageActionRowComponentBuilder, type TextChannel, type Guild, type Client,
} from "discord.js";
import { db, t, eq, and, desc, gte, inArray, sql } from "@aude/db";
import { ops, logActivity, ptero, lxc, stripAnsi, deleteServer, extendServer, createOrder, FREE_PERIOD_DAYS, appUrl, getServerAccess } from "@aude/core";
import { defaultAddress } from "@aude/core/domains";
import { createFreeServer } from "@aude/core/freeServer";
import { chat, llmReady } from "@aude/core/llm";
import { randomToken } from "@aude/core/security";
import { card, note, eph, btn, linkBtn, linkedUser, kindImg, cfg, isStaff, KIND_NAME, STATE_KO, date, ago, type V2 } from "./util";
import { gate } from "./manage";

type I = ChatInputCommandInteraction;
const won = (n: number) => `${n.toLocaleString()}원`;
const row = (...b: ReturnType<typeof btn>[]) => new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(...b);
const ORDER_KO: Record<string, string> = { NEW_SERVER: "새 서버", RENEWAL: "연장", UPGRADE: "업그레이드", POOL: "새 서버", POOL_RENEWAL: "연장", POOL_UPGRADE: "업그레이드", POINT_CHARGE: "포인트 충전", DOMAIN: "도메인", AI_CREDIT: "AI" };
const ORDER_ST: Record<string, string> = { PENDING: "결제 기다림", PAID: "결제됨", FULFILLED: "완료", CANCELLED: "취소", EXPIRED: "기간 지남", REFUNDED: "환불" };
const TICKET_ST: Record<string, string> = { OPEN: "접수됨", ANSWERED: "답변함", CLOSED: "끝남" };
export const REQUEST_KINDS = { transfer: "서버 이전", upgrade: "업그레이드", refund: "환불", delete: "서비스 삭제", outage: "장애 신고", tech: "기술 지원", billing: "결제 문의" } as const;

/** 고른 서버 (자동완성 값) */
const sid = (i: I) => i.options.getString("서버", true);

export async function handleCustomer(i: I): Promise<boolean> {
  switch (i.commandName) {
    case "주소": {
      const a = await gate(i, sid(i), "view"); if (!a) return true;
      const addr = await defaultAddress(a.server).catch(() => null);
      await i.reply(eph(card({ title: `${a.server.name} 접속 주소`, body: addr ? `\`${addr}\`` : "아직 주소가 없어요. 설치가 끝나면 생겨요.", thumb: kindImg(a.server.category), buttons: [linkBtn("주소 · 포트 설정", `/servers/${a.server.id}?tab=network`)] })));
      return true;
    }
    case "비밀번호": {
      const a = await gate(i, sid(i), "settings"); if (!a) return true;
      if (a.server.ownerId !== a.user.id) { await i.reply(eph(note("서버 주인만 바꿀 수 있어요.", "bad"))); return true; }
      await i.deferReply(eph({ flags: 0 }));
      try {
        const s = a.server;
        if (s.backend === "LXC") {
          const node = await db.query.nodes.findFirst({ where: eq(t.nodes.id, s.nodeId!) });
          const r = await lxc.setupSsh(node!, s.lxcName!, s.sshUser ?? "aude");
          await logActivity({ serverId: s.id, userId: a.user.id, action: "ssh.credentials_reset", meta: { via: "discord" } });
          await i.editReply(card({ title: "SSH 비밀번호를 새로 만들었어요", body: `아이디 \`${r.user}\`\n비밀번호 ||\`${(r as { password?: string }).password ?? "웹에서 확인"}\`||\n-# 이 메시지는 나에게만 보여요. 다른 곳에 붙여 두세요.`, tone: "ok" }));
          return true;
        }
        if (!a.user.pteroUserId) throw new Error("패널 계정이 없어요.");
        const pw = randomToken(18).replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
        const pu = await ptero.getUser(a.user.pteroUserId);
        await ptero.setUserPassword(a.user.pteroUserId, pu, pw);
        await logActivity({ serverId: s.id, userId: a.user.id, action: "sftp.password_set", meta: { via: "discord" } });
        await i.editReply(card({ title: "SFTP 비밀번호를 새로 만들었어요", body: `비밀번호 ||\`${pw}\`||\n-# 이 메시지는 나에게만 보여요. 다른 곳에 붙여 두세요.`, tone: "ok", buttons: [linkBtn("접속 정보 보기", `/servers/${s.id}?tab=files`)] }));
      } catch (e) { await i.editReply(note(e instanceof Error ? e.message : "바꾸지 못했어요.", "bad")); }
      return true;
    }
    case "재설치": {
      const a = await gate(i, sid(i), "danger"); if (!a) return true;
      await i.reply(eph(card({ title: `${a.server.name} 을(를) 다시 설치할까요?`, body: "서버 파일이 처음 상태로 돌아가요. 필요하면 먼저 `/백업` 을 만들어 주세요.", tone: "warn", rows: [row(btn(`cx:reinstall:${a.server.id}`, "다시 설치", ButtonStyle.Danger))] })));
      return true;
    }
    case "백업관리": {
      const a = await gate(i, sid(i), "backups"); if (!a) return true;
      await i.deferReply(eph({ flags: 0 }));
      const list = (await ops.backups.list(a.server).catch(() => [])).filter((b) => b.successful).slice(0, 5);
      if (!list.length) { await i.editReply(note("아직 백업이 없어요. `/백업` 으로 만들 수 있어요.")); return true; }
      await i.editReply(card({
        title: `${a.server.name} 백업`,
        items: list.map((b, n) => ({ text: `**${n + 1}. ${b.name}**\n${ago(new Date(b.createdAt))} · ${(b.bytes / 1024 / 1024).toFixed(0)}MB` })),
        rows: list.map((b, n) => row(btn(`bk:restore:${a.server.id}:${b.id}`, `${n + 1}번 되돌리기`), btn(`bk:get:${a.server.id}:${b.id}`, `${n + 1}번 받기`))),
      }));
      return true;
    }
    case "사용량": case "리포트": {
      const a = await gate(i, sid(i), "view"); if (!a) return true;
      await i.deferReply(eph({ flags: 0 }));
      await i.editReply(await usageCard(a.server, i.commandName === "리포트" ? 30 : 1));
      return true;
    }
    case "장애이력": {
      const a = await gate(i, sid(i), "view"); if (!a) return true;
      const ev = await db.select().from(t.activityLogs).where(and(eq(t.activityLogs.serverId, a.server.id), inArray(t.activityLogs.action, ["server.crashed", "health.down", "health.recovered", "server.auto_restarted", "resource.ram_high", "resource.cpu_high", "resource.disk_high"]), gte(t.activityLogs.createdAt, new Date(Date.now() - 30 * 86400_000)))).orderBy(desc(t.activityLogs.createdAt)).limit(15);
      const KO: Record<string, string> = { "server.crashed": "🔴 갑자기 꺼짐", "health.down": "🔴 응답 없음", "health.recovered": "🟢 다시 응답", "server.auto_restarted": "🔁 자동으로 다시 켬", "resource.ram_high": "🟠 RAM 부족", "resource.cpu_high": "🟠 CPU 과부하", "resource.disk_high": "🟠 저장공간 부족" };
      await i.reply(eph(card({ title: `${a.server.name} · 최근 30일 장애`, body: ev.length ? ev.map((e) => `${KO[e.action] ?? e.action} · ${ago(e.createdAt)}`).join("\n") : "최근 30일 동안 장애가 없었어요. 🎉", thumb: kindImg(a.server.category) })));
      return true;
    }
    case "자동복구": case "자동백업": {
      const a = await gate(i, sid(i), "settings"); if (!a) return true;
      const on = i.options.getBoolean("켜기", true);
      if (i.commandName === "자동복구") await db.update(t.servers).set({ autoRestartCrash: on }).where(eq(t.servers.id, a.server.id));
      else await db.update(t.servers).set({ autoBackup: on }).where(eq(t.servers.id, a.server.id));
      await logActivity({ serverId: a.server.id, userId: a.user.id, action: i.commandName === "자동복구" ? "settings.auto_restart" : "settings.auto_backup", meta: { on, via: "discord" } });
      await i.reply(eph(note(i.commandName === "자동복구" ? (on ? "🔁 서버가 갑자기 꺼지면 자동으로 다시 켤게요." : "자동 복구를 껐어요.") : (on ? "💾 하루에 한 번 자동으로 백업할게요." : "자동 백업을 껐어요."), "ok")));
      return true;
    }
    case "결제내역": {
      const u = await linkedUser(i.user.id);
      if (!u) { await i.reply(eph(note("먼저 `/연동` 으로 웹 계정과 연결해 주세요.", "warn"))); return true; }
      const os = await db.select().from(t.orders).where(eq(t.orders.userId, u.id)).orderBy(desc(t.orders.createdAt)).limit(8);
      await i.reply(eph(card({ title: "결제 내역", body: os.length ? os.map((o) => `${ORDER_KO[o.type] ?? o.type} · ${won(o.amountKrw)} · ${ORDER_ST[o.status] ?? o.status} · ${date(o.createdAt)}`).join("\n") : "아직 결제한 적이 없어요.", footer: `포인트 ${u.points.toLocaleString()}P`, buttons: [linkBtn("전체 보기", "/orders")] })));
      return true;
    }
    case "문의내역": {
      const u = await linkedUser(i.user.id);
      if (!u) { await i.reply(eph(note("먼저 `/연동` 으로 웹 계정과 연결해 주세요.", "warn"))); return true; }
      const ts = await db.select().from(t.supportTickets).where(eq(t.supportTickets.userId, u.id)).orderBy(desc(t.supportTickets.updatedAt)).limit(6);
      await i.reply(eph(card({ title: "내 문의", items: ts.length ? ts.map((x) => ({ text: `**${x.subject}**\n${TICKET_ST[x.status] ?? x.status} · ${ago(x.updatedAt)}`, button: linkBtn("열기", `/support/${x.id}`) })) : [{ text: "아직 문의한 적이 없어요." }] })));
      return true;
    }
    case "신청": {
      const kind = i.options.getString("종류", true) as keyof typeof REQUEST_KINDS;
      const modal = new ModalBuilder().setCustomId(`req:${kind}:${i.options.getString("서버") ?? "-"}`).setTitle(`${REQUEST_KINDS[kind]} 신청`).addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("body").setLabel("내용").setPlaceholder(kind === "outage" ? "언제부터 어떻게 안 되는지 적어 주세요" : "원하는 것을 적어 주세요").setStyle(TextInputStyle.Paragraph).setMaxLength(2000).setRequired(true)),
      );
      await i.showModal(modal);
      return true;
    }
    case "서버만들기": {
      const u = await linkedUser(i.user.id);
      if (!u) { await i.reply(eph(note("먼저 `/연동` 으로 웹 계정과 연결해 주세요.", "warn"))); return true; }
      const cat = i.options.getString("종류", true) as "MINECRAFT";
      const name = i.options.getString("이름")?.trim().slice(0, 60) || `${u.name}의 서버`;
      const plan = await db.query.plans.findFirst({ where: and(eq(t.plans.isFree, true), eq(t.plans.active, true), eq(t.plans.category, cat)) });
      if (!plan) { await i.reply(eph(card({ title: "무료로는 만들 수 없는 종류예요", body: "유료 서버는 웹에서 고를 수 있어요.", buttons: [linkBtn("요금제 보기", `/order?line=${cat}`)] }))); return true; }
      await i.deferReply(eph({ flags: 0 }));
      try {
        const s = await createFreeServer(u, { planId: plan.id, name }, null);
        await logActivity({ serverId: s.id, userId: u.id, action: "server.created", meta: { via: "discord" } });
        await i.editReply(card({ title: `${s.name} 을(를) 만들었어요`, body: `무료 ${KIND_NAME[cat] ?? ""} 서버예요. 설치가 끝나면 \`/서버시작\` 으로 켜요.\n${FREE_PERIOD_DAYS}일마다 \`/서버갱신\` 으로 무료로 늘려요.`, thumb: kindImg(cat), tone: "ok", buttons: [linkBtn("서버 열기", `/servers/${s.id}`)] }));
      } catch (e) {
        const msg = e instanceof Error ? e.message : "만들지 못했어요.";
        await i.editReply(card({ title: "만들지 못했어요", body: msg, tone: "warn", buttons: /인증/.test(msg) ? [linkBtn("인증하기", "/verify")] : [linkBtn("웹에서 만들기", "/order?mode=free")] }));
      }
      return true;
    }
    case "서버삭제": {
      const a = await gate(i, sid(i), "danger"); if (!a) return true;
      const modal = new ModalBuilder().setCustomId(`del:${a.server.id}`).setTitle("서버 지우기").addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("name").setLabel(`확인을 위해 서버 이름(${a.server.name.slice(0, 20)})을 적어 주세요`).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60)),
      );
      await i.showModal(modal);
      return true;
    }
    case "ai": {
      await aiControl(i);
      return true;
    }
  }
  return false;
}

// ───── 사용량 · 월간 리포트 ─────
async function usageCard(s: typeof t.servers.$inferSelect, days: number): Promise<V2> {
  const since = new Date(Date.now() - days * 86400_000);
  const [m] = await db.select({
    cpuAvg: sql<number>`coalesce(avg(${t.resourceSamples.cpu}), 0)::float`, cpuMax: sql<number>`coalesce(max(${t.resourceSamples.cpu}), 0)::float`,
    ramAvg: sql<number>`coalesce(avg(${t.resourceSamples.memoryMb}), 0)::float`, ramMax: sql<number>`coalesce(max(${t.resourceSamples.memoryMb}), 0)::float`,
    disk: sql<number>`coalesce(max(${t.resourceSamples.diskMb}), 0)::float`, n: sql<number>`count(*)::int`,
  }).from(t.resourceSamples).where(and(eq(t.resourceSamples.serverId, s.id), gte(t.resourceSamples.createdAt, since)));
  const r = await ops.resources(s).catch(() => null);
  const crashes = await db.select({ n: sql<number>`count(*)::int` }).from(t.activityLogs).where(and(eq(t.activityLogs.serverId, s.id), eq(t.activityLogs.action, "server.crashed"), gte(t.activityLogs.createdAt, since)));
  const limit = r?.memoryLimitMb ?? 0;
  const tight = limit > 0 && (m?.ramMax ?? 0) >= limit * 0.9;
  const up = m?.n ? Math.min(100, Math.round((m.n / (days * 1440)) * 1000) / 10) : 0;
  return card({
    title: `${s.name} · ${days === 1 ? "오늘 사용량" : "최근 30일 리포트"}`,
    thumb: kindImg(s.category),
    body: [
      `CPU 평균 ${Math.round(m?.cpuAvg ?? 0)}% · 최고 ${Math.round(m?.cpuMax ?? 0)}%`,
      `RAM 평균 ${Math.round(m?.ramAvg ?? 0)}MB · 최고 ${Math.round(m?.ramMax ?? 0)}MB${limit ? ` / ${limit}MB` : ""}`,
      `저장공간 ${((m?.disk ?? 0) / 1024).toFixed(1)}GB${r?.diskLimitMb ? ` / ${(r.diskLimitMb / 1024).toFixed(0)}GB` : ""}`,
      days > 1 ? `켜져 있던 시간 약 ${up}% · 갑자기 꺼진 횟수 ${crashes[0]?.n ?? 0}번` : `지금 ${r ? STATE_KO[r.state] ?? r.state : "확인 못 함"}`,
      tight ? "\n⚠️ RAM 을 거의 다 쓰고 있어요. 더 큰 요금제로 올리면 렉이 줄어요." : "",
    ].filter(Boolean).join("\n"),
    tone: tight ? "warn" : "brand",
    buttons: tight ? [linkBtn("업그레이드", `/servers/${s.id}?tab=plan`)] : [linkBtn("그래프 보기", `/servers/${s.id}`)],
    footer: `${date(s.expiresAt)} 까지`,
  });
}

// ───── 버튼 ─────
export async function onCustomerButton(i: ButtonInteraction, kind: string, a: string, b: string, c?: string): Promise<boolean> {
  if (kind === "cx" && a === "reinstall") {
    const g = await gate(i, b, "danger"); if (!g) return true;
    await i.deferUpdate();
    try { await ops.reinstall(g.server); await logActivity({ serverId: g.server.id, userId: g.user.id, action: "server.reinstall", meta: { via: "discord" } }); await i.editReply(note(`🔧 **${g.server.name}** 을(를) 다시 설치하고 있어요.`, "ok")); }
    catch { await i.editReply(note("다시 설치하지 못했어요. 잠시 뒤 해 주세요.", "bad")); }
    return true;
  }
  if (kind === "cx" && a === "renew") {
    const g = await gate(i, b, "billing"); if (!g) return true;
    await i.deferUpdate();
    try {
      const o = await createOrder({ userId: g.user.id, type: "RENEWAL", method: "POINTS", payload: { serverId: g.server.id } });
      await i.editReply(note(`✅ **${g.server.name}** 을(를) 30일 늘렸어요 (${won(o.amountKrw)}, 포인트).`, "ok"));
    } catch (e) { await i.editReply(card({ title: "연장하지 못했어요", body: e instanceof Error ? e.message : "", tone: "warn", buttons: [linkBtn("웹에서 결제", `/servers/${g.server.id}`), linkBtn("포인트 충전", "/points")] })); }
    return true;
  }
  if (kind === "bk" && c) {
    const g = await gate(i, b, "backups"); if (!g) return true;
    if (a === "get") {
      await i.deferReply(eph({ flags: 0 }));
      const url = await ops.backups.downloadUrl(g.server, c).catch(() => null);
      await i.editReply(url ? card({ title: "백업 받기", body: "링크는 잠깐만 쓸 수 있어요. 남에게 보내지 마세요.", buttons: [linkBtn("받기", url)] }) : note("링크를 만들지 못했어요.", "bad"));
      return true;
    }
    if (a === "restore") {
      await i.reply(eph(card({ title: "이 백업으로 되돌릴까요?", body: "지금 파일은 백업 때 상태로 바뀌어요. 서버가 잠깐 꺼져요.", tone: "warn", rows: [row(btn(`bk:restoreok:${b}:${c}`, "되돌리기", ButtonStyle.Danger))] })));
      return true;
    }
    if (a === "restoreok") {
      await i.deferUpdate();
      try { await ops.backups.restore(g.server, c); await logActivity({ serverId: g.server.id, userId: g.user.id, action: "backup.restore", meta: { via: "discord" } }); await i.editReply(note("⏪ 백업으로 되돌리고 있어요. 몇 분 걸려요.", "ok")); }
      catch { await i.editReply(note("되돌리지 못했어요.", "bad")); }
      return true;
    }
  }
  if (kind === "ai" && a === "run") return runAiAction(i, b), true;
  return false;
}

/** 무료 서버 갱신 · 유료는 포인트 연장 버튼 (예전 /서버갱신) */
export async function renewCard(i: ChatInputCommandInteraction, s: typeof t.servers.$inferSelect, userId: string) {
  const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, s.planId) });
  if (!plan) return i.reply(eph(note("요금제를 찾지 못했어요.", "bad")));
  if (plan.isFree) {
    if (s.expiresAt.getTime() - Date.now() > 2 * 86400_000) return i.reply(eph(note(`무료 서버는 끝나기 2일 전부터 늘릴 수 있어요. 지금은 ${date(s.expiresAt)} 까지예요.`, "warn")));
    await extendServer(s.id, FREE_PERIOD_DAYS, userId, "free-renew");
    return i.reply(eph(note(`✅ **${s.name}** 을(를) ${FREE_PERIOD_DAYS}일 늘렸어요.`, "ok")));
  }
  if (s.poolId) return i.reply(eph(card({ title: "연장", body: "웹에서 결제하면 바로 늘어나요.", buttons: [linkBtn("연장하기", `/servers?renew=${s.poolId}`)] })));
  return i.reply(eph(card({ title: `${s.name} 30일 연장`, body: `${won(plan.priceKrw)} · 지금 ${date(s.expiresAt)} 까지`, thumb: kindImg(s.category), rows: [row(btn(`cx:renew:${s.id}`, "포인트로 연장", ButtonStyle.Success))], buttons: [linkBtn("카드로 결제", `/servers/${s.id}`)] })));
}

// ───── 모달: 신청 · 서버 삭제 ─────
export async function onCustomerModal(i: ModalSubmitInteraction): Promise<boolean> {
  if (i.customId.startsWith("del:")) {
    const id = i.customId.slice(4);
    const g = await gate(i, id, "danger"); if (!g) return true;
    if (i.fields.getTextInputValue("name").trim() !== g.server.name) { await i.reply(eph(note("서버 이름이 달라요. 지우지 않았어요.", "warn"))); return true; }
    await i.deferReply(eph({ flags: 0 }));
    try { await deleteServer(id, g.user.id); await i.editReply(note(`🗑️ **${g.server.name}** 을(를) 지웠어요.`, "ok")); }
    catch (e) { await i.editReply(note(e instanceof Error ? e.message : "지우지 못했어요.", "bad")); }
    return true;
  }
  if (i.customId.startsWith("req:")) {
    const [, kind, server] = i.customId.split(":") as [string, keyof typeof REQUEST_KINDS, string];
    const u = await linkedUser(i.user.id);
    if (!u) { await i.reply(eph(note("먼저 `/연동` 으로 웹 계정과 연결해 주세요.", "warn"))); return true; }
    await i.deferReply(eph({ flags: 0 }));
    const sv = server !== "-" ? await getServerAccess(server, u).catch(() => null) : null;
    const tk = await createTicket(i.client, { userId: u.id, discordId: i.user.id, subject: `${REQUEST_KINDS[kind]} 신청${sv ? ` · ${sv.server.name}` : ""}`, body: i.fields.getTextInputValue("body"), category: kind, serverId: sv?.server.id ?? null });
    await i.editReply(card({ title: "신청을 받았어요", body: `분류 **${REQUEST_KINDS[kind]}** · 우선순위 **${PRI_KO[tk.priority]}**\n운영진이 확인하면 DM 으로 알려 드릴게요.`, tone: "ok", buttons: [linkBtn("진행 상황 보기", `/support/${tk.id}`)] }));
    return true;
  }
  return false;
}

// ───── 문의 만들기: AI 가 분류 · 우선순위를 정하고, 담당자를 자동으로 고르고, 오류 로그를 붙인다 ─────
export const PRI_KO: Record<string, string> = { urgent: "긴급", high: "높음", normal: "보통", low: "낮음" };
export async function classify(text: string): Promise<{ category: string; priority: string }> {
  const fallback = { category: /환불/.test(text) ? "refund" : /결제|입금|카드/.test(text) ? "billing" : /안 ?켜|꺼져|접속.*안|먹통|장애/.test(text) ? "outage" : "tech", priority: /급해|긴급|전혀|다 날아|해킹/.test(text) ? "urgent" : "normal" };
  if (!llmReady()) return fallback;
  const r = await chat({ messages: [
    { role: "system", content: `호스팅 고객 문의를 분류해. JSON 하나만: {"category": "tech|billing|refund|outage|transfer|upgrade|delete|other", "priority": "urgent|high|normal|low"}. 서버가 완전히 안 되거나 데이터 손실 · 보안 문제면 urgent, 결제가 됐는데 처리가 안 됐으면 high.` },
    { role: "user", content: text.slice(0, 1500) },
  ], json: true, maxTokens: 60, temperature: 0 }).catch(() => null);
  try { const j = JSON.parse(r?.text.replace(/^```(json)?|```$/g, "").trim() ?? ""); return { category: String(j.category ?? fallback.category), priority: ["urgent", "high", "normal", "low"].includes(j.priority) ? j.priority : fallback.priority }; }
  catch { return fallback; }
}

/** 맡은 문의가 가장 적은 운영진 (디스코드 운영진 역할) */
async function pickStaff(guild: Guild | null) {
  const role = await cfg("staffRoleId");
  if (!guild || !role) return null;
  const members = (await guild.members.fetch().catch(() => null))?.filter((m) => m.roles.cache.has(role) && !m.user.bot);
  if (!members?.size) return null;
  const open = await db.select({ who: t.supportTickets.claimedBy, n: sql<number>`count(*)::int` }).from(t.supportTickets).where(inArray(t.supportTickets.status, ["OPEN", "ANSWERED"])).groupBy(t.supportTickets.claimedBy);
  const load = new Map(open.map((x) => [x.who, x.n]));
  // 접속해 있는 사람을 먼저
  return [...members.values()].sort((a, b) => Number(b.presence?.status === "online") - Number(a.presence?.status === "online") || (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0))[0] ?? null;
}

export async function createTicket(client: Client, x: { userId: string; discordId: string; subject: string; body: string; category?: string; serverId: string | null }) {
  const c = await classify(`${x.subject}\n${x.body}`);
  const category = x.category && x.category !== "billing" ? x.category : c.category;
  const priority = x.category === "outage" && c.priority === "normal" ? "high" : c.priority;
  const home = client.guilds.cache.get(process.env.DISCORD_GUILD_ID ?? "") ?? null;
  const staff = await pickStaff(home);
  const [tk] = await db.insert(t.supportTickets).values({ userId: x.userId, subject: x.subject.slice(0, 120), serverId: x.serverId, category, priority, claimedBy: staff?.id ?? null }).returning();
  await db.insert(t.supportMessages).values({ ticketId: tk!.id, authorId: x.userId, body: x.body.slice(0, 5000), isStaff: false });
  // 장애 · 기술 문의면 최근 로그를 붙인다
  let logs = "";
  if (x.serverId && ["outage", "tech"].includes(category)) {
    const s = await db.query.servers.findFirst({ where: eq(t.servers.id, x.serverId) });
    if (s) logs = (await ops.recentLogs(s).catch(() => [] as string[])).map(stripAnsi).filter((l) => l.trim()).slice(-60).join("\n");
    if (logs) await db.insert(t.supportMessages).values({ ticketId: tk!.id, authorId: x.userId, body: `자동으로 붙인 최근 로그\n\n${logs.slice(-6000)}`, isStaff: false });
  }
  // 운영진 로그 채널에 알림
  const chId = await cfg("adminLogChannelId");
  const ch = chId ? ((await client.channels.fetch(chId).catch(() => null)) as TextChannel | null) : null;
  await ch?.send({
    ...card({ title: `새 문의 · ${x.subject}`, body: `${x.body.slice(0, 800)}\n\n분류 ${category} · 우선순위 **${PRI_KO[priority]}** · <@${x.discordId}>${staff ? `\n담당 <@${staff.id}>` : ""}`, tone: priority === "urgent" ? "bad" : priority === "high" ? "warn" : "brand", buttons: [linkBtn("관리자 화면", appUrl(`/admin#tickets`))] }),
    files: logs ? [new AttachmentBuilder(Buffer.from(logs, "utf8"), { name: "logs.txt" })] : [],
  }).catch(() => undefined);
  return { id: tk!.id, category, priority };
}

/** 디스코드 문의 채널 안의 고객 글로 분류 · 담당자를 정한다 (첫 메시지 한 번) */
export async function triageTicketChannel(ch: TextChannel, ticketId: string, text: string, guild: Guild) {
  const tk = await db.query.supportTickets.findFirst({ where: eq(t.supportTickets.id, ticketId) });
  if (!tk || tk.category) return;
  const c = await classify(text);
  const staff = tk.claimedBy ? null : await pickStaff(guild);
  await db.update(t.supportTickets).set({ category: c.category, priority: c.priority, subject: text.slice(0, 80) || tk.subject, ...(staff ? { claimedBy: staff.id } : {}) }).where(eq(t.supportTickets.id, ticketId));
  await ch.send(note(`분류 **${c.category}** · 우선순위 **${PRI_KO[c.priority]}**${staff ? ` · 담당 <@${staff.id}>` : ""}`)).catch(() => undefined);
}

// ───── AI 로 말해서 관리: 하고 싶은 걸 말하면 무엇을 할지 보여 주고, 버튼을 누르면 한다 ─────
const ACTIONS = ["status", "start", "stop", "restart", "logs", "backup", "why", "address", "usage", "renew", "answer"] as const;
const ACT_KO: Record<string, string> = { status: "상태 보기", start: "켜기", stop: "끄기", restart: "다시 시작", logs: "로그 보기", backup: "백업 만들기", why: "문제 찾기", address: "주소 보기", usage: "사용량 보기", renew: "연장" };
async function aiControl(i: ChatInputCommandInteraction) {
  const u = await linkedUser(i.user.id);
  if (!u) return i.reply(eph(note("먼저 `/연동` 으로 웹 계정과 연결해 주세요.", "warn")));
  if (!llmReady()) return i.reply(eph(note("지금은 AI 를 쓸 수 없어요.", "warn")));
  await i.deferReply(eph({ flags: 0 }));
  const servers = await db.select({ id: t.servers.id, name: t.servers.name, category: t.servers.category }).from(t.servers).where(and(eq(t.servers.ownerId, u.id), inArray(t.servers.status, ["ACTIVE", "EXPIRED"]))).limit(20);
  const text = i.options.getString("할말", true).slice(0, 500);
  const r = await chat({ messages: [
    { role: "system", content: `사용자의 말을 서버 관리 동작 하나로 바꿔. JSON 하나만: {"action": "${ACTIONS.join("|")}", "server": "서버 id 또는 null", "reply": "사용자에게 할 한 문장 (해요체)"}.
동작으로 할 수 없는 질문이면 action 은 answer 로 하고 reply 에 짧게 답해. 서버가 하나면 그 서버. 사용자의 서버: ${servers.map((s) => `${s.name}(id ${s.id}, ${s.category})`).join(", ") || "없음"}` },
    { role: "user", content: text },
  ], json: true, maxTokens: 200, temperature: 0 }).catch(() => null);
  let j: { action?: string; server?: string | null; reply?: string } = {};
  try { j = JSON.parse(r?.text.replace(/^```(json)?|```$/g, "").trim() ?? "{}"); } catch { /* 아래에서 */ }
  const act = ACTIONS.includes(j.action as never) ? j.action! : "answer";
  const sv = servers.find((s) => s.id === j.server) ?? (servers.length === 1 ? servers[0] : undefined);
  if (act === "answer" || !sv) return i.editReply(note(j.reply?.slice(0, 1000) || (servers.length ? "어떤 서버인지 이름을 같이 말해 주세요." : "아직 서버가 없어요. `/서버만들기` 로 무료 서버를 만들 수 있어요.")));
  return i.editReply(card({ title: `${sv.name} · ${ACT_KO[act]}`, body: j.reply?.slice(0, 500) || "이렇게 할까요?", thumb: kindImg(sv.category), rows: [row(btn(`ai:run:${act}|${sv.id}`, "예, 할게요", ["stop", "restart"].includes(act) ? ButtonStyle.Danger : ButtonStyle.Primary))] }));
}

async function runAiAction(i: ButtonInteraction, payload: string) {
  const [act, id] = payload.split("|") as [string, string];
  const { power, statusCard } = await import("./commands");
  const { showLogs, makeBackup, findProblem } = await import("./manage");
  if (act === "start" || act === "stop" || act === "restart") return power(i, id, act);
  if (act === "logs") return showLogs(i, id);
  if (act === "backup") return makeBackup(i, id);
  if (act === "why") return findProblem(i, id);
  const g = await gate(i, id, "view"); if (!g) return;
  if (act === "status") return i.reply(eph(await statusCard(g.server)));
  if (act === "address") { const addr = await defaultAddress(g.server).catch(() => null); return i.reply(eph(note(addr ? `접속 주소: \`${addr}\`` : "아직 주소가 없어요."))); }
  if (act === "usage") { await i.deferReply(eph({ flags: 0 })); return i.editReply(await usageCard(g.server, 1)); }
  if (act === "renew") return i.reply(eph(card({ title: "연장", body: "`/서버갱신` 으로 바로 늘릴 수 있어요.", buttons: [linkBtn("웹에서 연장", `/servers/${id}`)] })));
}
