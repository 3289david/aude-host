// 디스코드 운영진 명령 (Audest 디스코드에서만): 고객 조회 · 서버 원격 제어/정지/해제/강제 종료 · 전체 상태 · 이상 사용
// · 쿠폰 발급 · 장애 일괄 알림 · 감사 로그. 모든 일은 activity_logs 에 admin.discord.* 로 남긴다.
import { randomBytes } from "node:crypto";
import { type ChatInputCommandInteraction, type TextChannel } from "discord.js";
import { db, t, eq, and, desc, gte, inArray, sql, ilike, or, count } from "@aude/db";
import { ops, logActivity, suspendServer, dmUser } from "@aude/core";
import { card, note, eph, linkBtn, isStaff, STATE_KO, KIND_NAME, ago, date } from "./util";
import { postAnnouncement } from "./helpdesk";

const won = (n: number) => `${n.toLocaleString()}원`;
const audit = (actor: string, action: string, meta: Record<string, unknown> = {}, serverId?: string) => logActivity({ serverId: serverId ?? null, userId: null, action: `admin.discord.${action}`, meta: { by: actor, ...meta } });

async function findUser(q: string) {
  const id = q.replace(/[<@!>]/g, "");
  return db.query.users.findFirst({ where: or(eq(t.users.discordId, id), eq(t.users.id, q), ilike(t.users.email, q)) });
}

export async function handleAdmin(i: ChatInputCommandInteraction): Promise<boolean> {
  const names = ["고객", "관리", "전체상태", "쿠폰발급", "장애알림", "감사로그"];
  if (!names.includes(i.commandName)) return false;
  if (!(await isStaff(i.guild?.members.cache.get(i.user.id)))) { await i.reply(eph(note("운영진만 쓸 수 있어요.", "bad"))); return true; }
  const by = `${i.user.username} (${i.user.id})`;

  switch (i.commandName) {
    case "고객": {
      const u = await findUser(i.options.getString("누구", true).trim());
      if (!u) { await i.reply(eph(note("회원을 찾지 못했어요. 이메일 · 디스코드 멘션 · 회원 ID 로 찾아요.", "warn"))); return true; }
      const servers = await db.select().from(t.servers).where(and(eq(t.servers.ownerId, u.id), sql`${t.servers.status} <> 'DELETED'`)).orderBy(desc(t.servers.createdAt)).limit(10);
      const orders = await db.select().from(t.orders).where(eq(t.orders.userId, u.id)).orderBy(desc(t.orders.createdAt)).limit(5);
      const [paid] = await db.select({ s: sql<number>`coalesce(sum(${t.orders.amountKrw}), 0)::int` }).from(t.orders).where(and(eq(t.orders.userId, u.id), inArray(t.orders.status, ["PAID", "FULFILLED"])));
      await audit(by, "user.view", { userId: u.id });
      await i.reply(eph(card({
        title: `${u.name}${u.banned ? " · 🚫 제한됨" : ""}`,
        body: [`${u.email} · ${u.role}`, `포인트 ${u.points.toLocaleString()}P · 누적 결제 ${won(paid?.s ?? 0)}`, `이메일 ${u.emailVerifiedAt ? "✅" : "❌"} · 휴대폰 ${u.phoneVerifiedAt ? "✅" : "❌"} · 가입 ${date(u.createdAt)}`].join("\n"),
        items: [
          { text: `### 서버 ${servers.length}개\n${servers.map((s) => `\`${s.id.slice(0, 8)}\` ${s.name} · ${KIND_NAME[s.category] ?? s.category} · ${s.status} · ${date(s.expiresAt)}`).join("\n") || "없음"}` },
          { text: `### 최근 주문\n${orders.map((o) => `${o.type} ${won(o.amountKrw)} · ${o.status} · ${ago(o.createdAt)}`).join("\n") || "없음"}` },
        ],
        buttons: [linkBtn("관리자 화면", `/admin#users`)],
      })));
      return true;
    }
    case "관리": {
      const q = i.options.getString("서버", true).trim(), act = i.options.getString("동작", true);
      const s = await db.query.servers.findFirst({ where: or(eq(t.servers.id, q), ilike(t.servers.id, `${q}%`)) });
      if (!s) { await i.reply(eph(note("서버를 찾지 못했어요. 서버 ID(앞 8자리도 돼요)를 넣어 주세요.", "warn"))); return true; }
      await i.deferReply(eph({ flags: 0 }));
      try {
        if (act === "status") {
          const r = await ops.resources(s).catch(() => null);
          await i.editReply(card({ title: `${s.name} (${s.status})`, body: r ? `${STATE_KO[r.state] ?? r.state} · CPU ${Math.round(r.cpuPercent)}% · RAM ${Math.round(r.memoryMb)}/${r.memoryLimitMb}MB · 디스크 ${(r.diskMb / 1024).toFixed(1)}GB` : "닿지 않아요.", buttons: [linkBtn("관리자 화면", `/admin#servers`)] }));
          return true;
        }
        const reason = i.options.getString("이유") ?? "운영진 조치";
        if (act === "suspend") { await suspendServer(s.id, "SUSPENDED", reason); void dmUser(s.ownerId, { title: `${s.name} 서버가 정지됐어요`, body: `이유: ${reason}\n궁금하면 문의를 열어 주세요.`, link: "/support", linkLabel: "문의하기", tone: "bad" }); }
        else if (act === "unsuspend") { await ops.unsuspend(s); await db.update(t.servers).set({ status: "ACTIVE" }).where(eq(t.servers.id, s.id)); void dmUser(s.ownerId, { title: `${s.name} 서버 정지를 풀었어요`, body: "다시 쓸 수 있어요.", link: `/servers/${s.id}`, linkLabel: "서버 열기", tone: "ok" }); }
        else await ops.power(s, act as "start" | "stop" | "restart" | "kill");
        await audit(by, `server.${act}`, { reason }, s.id);
        await i.editReply(note(`✅ ${s.name} · ${act} 했어요.`, "ok"));
      } catch (e) { await i.editReply(note(e instanceof Error ? e.message : "실패했어요.", "bad")); }
      return true;
    }
    case "전체상태": {
      await i.deferReply(eph({ flags: 0 }));
      const by = await db.select({ status: t.servers.status, n: count() }).from(t.servers).groupBy(t.servers.status);
      const nodes = await db.select().from(t.nodes);
      const perNode = await db.select({ node: t.servers.nodeId, n: count(), ram: sql<number>`coalesce(sum(${t.plans.memoryMb}), 0)::int` }).from(t.servers).innerJoin(t.plans, eq(t.plans.id, t.servers.planId)).where(eq(t.servers.status, "ACTIVE")).groupBy(t.servers.nodeId);
      // 최근 1시간 평균 CPU 가 높은 서버 (악용 · 이상 사용 후보)
      const hot = await db.select({ id: t.resourceSamples.serverId, cpu: sql<number>`avg(${t.resourceSamples.cpu})::float`, ram: sql<number>`avg(${t.resourceSamples.memoryMb})::float` }).from(t.resourceSamples).where(gte(t.resourceSamples.createdAt, new Date(Date.now() - 3600_000))).groupBy(t.resourceSamples.serverId).orderBy(desc(sql`avg(${t.resourceSamples.cpu})`)).limit(5);
      const names = hot.length ? new Map((await db.select({ id: t.servers.id, name: t.servers.name, cpu: t.servers.extraCpuPercent }).from(t.servers).where(inArray(t.servers.id, hot.map((h) => h.id)))).map((x) => [x.id, x.name])) : new Map();
      const [today] = await db.select({ n: count(), s: sql<number>`coalesce(sum(${t.orders.amountKrw}), 0)::int` }).from(t.orders).where(and(inArray(t.orders.status, ["PAID", "FULFILLED"]), gte(t.orders.paidAt, new Date(new Date().setHours(0, 0, 0, 0)))));
      const [bank] = await db.select({ n: count() }).from(t.orders).where(and(eq(t.orders.status, "PENDING"), eq(t.orders.method, "BANK_TRANSFER")));
      await i.editReply(card({
        title: "전체 상태",
        body: `${by.map((x) => `${x.status} ${x.n}`).join(" · ")}\n오늘 결제 ${today?.n ?? 0}건 · ${won(today?.s ?? 0)} · 입금 기다림 ${bank?.n ?? 0}건`,
        items: [
          { text: `### 노드\n${nodes.map((n) => { const p = perNode.find((x) => x.node === n.id); return `${n.maintenance ? "🟡" : "🟢"} ${n.name} · 서버 ${p?.n ?? 0}개 · RAM ${Math.round(((p?.ram ?? 0) / Math.max(1, n.memoryMb)) * 100)}% 배정`; }).join("\n") || "없음"}` },
          { text: `### 지난 1시간 CPU 많이 쓴 서버\n${hot.map((h) => `\`${h.id.slice(0, 8)}\` ${names.get(h.id) ?? "?"} · CPU ${Math.round(h.cpu)}% · RAM ${Math.round(h.ram)}MB`).join("\n") || "없음"}` },
        ],
        buttons: [linkBtn("관리자 화면", "/admin")],
      }));
      return true;
    }
    case "쿠폰발급": {
      const percent = i.options.getInteger("할인", true), days = i.options.getInteger("일수") ?? 30, who = i.options.getString("누구");
      const u = who ? await findUser(who.trim()) : null;
      if (who && !u) { await i.reply(eph(note("회원을 찾지 못했어요.", "warn"))); return true; }
      const ALPHA = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", code = `ADM-${Array.from(randomBytes(8), (x) => ALPHA[x % ALPHA.length]).join("")}`;
      await db.insert(t.coupons).values({ code, percentOff: percent, maxUses: u ? 1 : i.options.getInteger("횟수") ?? 1, perUser: 1, ownerUserId: u?.id ?? null, appliesTo: ["NEW_SERVER", "RENEWAL", "UPGRADE", "POOL", "POOL_RENEWAL", "POOL_UPGRADE"], expiresAt: new Date(Date.now() + days * 86400_000) });
      await audit(by, "coupon.issue", { code, percent, days, userId: u?.id });
      if (u) void dmUser(u.id, { title: `${percent}% 할인 쿠폰을 드렸어요`, body: `쿠폰 \`${code}\` · ${days}일 안에 써요. 결제할 때 자동으로 붙어요.`, link: "/event", linkLabel: "내 쿠폰", tone: "ok" });
      await i.reply(eph(note(`🎟️ \`${code}\` · ${percent}% · ${days}일${u ? ` · ${u.name} 님에게 넣었어요` : ""}`, "ok")));
      return true;
    }
    case "장애알림": {
      const nodeQ = i.options.getString("노드"), text = i.options.getString("내용", true), done = i.options.getBoolean("복구") ?? false;
      await i.deferReply(eph({ flags: 0 }));
      const node = nodeQ ? await db.query.nodes.findFirst({ where: or(eq(t.nodes.id, nodeQ), ilike(t.nodes.name, nodeQ)) }) : null;
      if (nodeQ && !node) { await i.editReply(note("노드를 찾지 못했어요.", "warn")); return true; }
      const owners = node ? [...new Set((await db.select({ o: t.servers.ownerId }).from(t.servers).where(and(eq(t.servers.nodeId, node.id), eq(t.servers.status, "ACTIVE")))).map((x) => x.o))] : [];
      for (const o of owners) {
        void dmUser(o, { title: done ? "장애가 해결됐어요" : "서버에 장애가 있어요", body: text, link: "/status", linkLabel: "서비스 상태", tone: done ? "ok" : "bad" });
        await db.insert(t.userMessages).values({ userId: o, title: done ? "장애 해결" : "장애 안내", body: text }).catch(() => undefined);
      }
      await postAnnouncement(i.client, { title: done ? "장애가 해결됐어요" : `장애 안내${node ? ` · ${node.name}` : ""}`, body: text, ping: done ? "none" : "here" }, i.channel as TextChannel).catch(() => undefined);
      await audit(by, done ? "outage.resolved" : "outage.notice", { node: node?.name, owners: owners.length, text: text.slice(0, 200) });
      await i.editReply(note(`📣 공지를 올리고${owners.length ? ` 고객 ${owners.length}명에게 DM 을 보냈어요` : "어요"}.`, "ok"));
      return true;
    }
    case "감사로그": {
      const rows = await db.select().from(t.activityLogs).where(sql`${t.activityLogs.action} like 'admin.%'`).orderBy(desc(t.activityLogs.createdAt)).limit(15);
      await i.reply(eph(card({ title: "최근 관리자 작업", body: rows.map((r) => `${ago(r.createdAt)} · \`${r.action}\`${(r.meta as { by?: string } | null)?.by ? ` · ${(r.meta as { by: string }).by.split(" (")[0]}` : ""}`).join("\n") || "기록이 없어요.", buttons: [linkBtn("전체 기록", "/admin#activity")] })));
      return true;
    }
  }
  return false;
}
