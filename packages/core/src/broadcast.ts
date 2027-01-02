// 관리자 안내 보내기: 알림함 · 이메일 · 문자 · 디스코드 공지 · 사이트 배너를 한 번에.
// 디스코드 공지와 사이트 배너는 사람마다가 아니라 한 번만 올린다 (만들 때 바로).
// 만들면 바로 SENDING 이 되고, 워커가 30초마다 회원 100명씩 이어서 보낸다 (cursor 에 마지막 회원 ID).
// 광고 · 이벤트(ad)는 광고 받기에 동의한 회원에게만 보내고, 제목 앞에 (광고) 와 수신 거부 방법을 붙인다.
import { db, t, eq, and, or, gt, lt, inArray, isNull, sql, desc, count, type SQL } from "@aude/db";
import type { BroadcastAudience, BroadcastBanner, BroadcastChannel, BroadcastLook } from "@aude/db/schema";
import { sendMail, mailLayout, button, escapeHtml as esc, MAIL_ARTS, type MailArt, type MailLook } from "./mail";
import { sendSms, openPhone, smsReady } from "./sms";
import { APP_NAME, appUrl } from "./env";
import { discord, getDiscordConfig } from "./discord";

export const CHANNELS: BroadcastChannel[] = ["inbox", "email", "sms", "discord", "banner"];
/** 한 번만 올리는 곳 */
const ONCE = new Set<BroadcastChannel>(["discord", "banner"]);
const perUser = (chs: BroadcastChannel[]) => chs.filter((c) => !ONCE.has(c));
const BATCH = 100;
type Draft = { title: string; body: string; channels: BroadcastChannel[]; audience: BroadcastAudience; ad: boolean; banner?: BroadcastBanner | null; look?: BroadcastLook | null; /** 예약: 이 시각에 보낸다 */ sendAt?: Date | null };
type Who = { id: string; email: string; phoneEnc: string | null };

/** 받을 회원 조건 */
function audienceWhere(a: BroadcastAudience, ad: boolean): SQL {
  const u = t.users, parts: (SQL | undefined)[] = [isNull(u.deletedAt), eq(u.banned, false), sql`${u.email} not like '%@deleted.invalid'`];
  if (a.kind === "servers") parts.push(sql`exists (select 1 from servers s where s.owner_id = ${u.id} and s.status = 'ACTIVE'${a.nodeId ? sql` and s.node_id = ${a.nodeId}` : sql``}${a.category ? sql` and s.category::text = ${a.category}` : sql``})`);
  if (a.kind === "paid") parts.push(sql`exists (select 1 from orders o where o.user_id = ${u.id} and o.status in ('PAID', 'FULFILLED'))`);
  if (a.kind === "emails") { const list = cleanEmails(a.emails ?? []); parts.push(list.length ? inArray(sql`lower(${u.email})`, list) : sql`false`); }
  // 광고는 받기로 한 사람에게만 (기본 꺼짐)
  if (ad) parts.push(sql`${u.mailPrefs}->>'marketing' = 'true'`);
  return and(...parts)!;
}
export const cleanEmails = (list: string[]) => [...new Set(list.map((e) => e.trim().toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))].slice(0, 5000);

function check(d: Draft) {
  if (!d.title.trim() || !d.body.trim()) throw new Error("제목과 내용을 적어 주세요.");
  if (!d.channels.length) throw new Error("보낼 곳을 하나 이상 골라 주세요.");
  if (d.channels.includes("sms") && !smsReady()) throw new Error("문자 발송 설정이 아직 없어요. 문자는 빼고 보내 주세요.");
}

/** 디스코드 공지 채널 (봇 설정의 announceChannelId) */
async function announceChannel() {
  const ch = process.env.DISCORD_BOT_TOKEN ? await getDiscordConfig("announceChannelId") : undefined;
  if (!ch) throw new Error("디스코드 공지 채널이 정해지지 않았어요. 디스코드에서 /설정 단순화 를 하거나 디스코드 설정에 announceChannelId 를 넣어 주세요.");
  return ch;
}

/** 디스코드 공지 · 사이트 배너: 한 번만 */
async function postOnce(d: Draft, tally: Record<string, number>) {
  for (const ch of d.channels.filter((c) => ONCE.has(c))) {
    try {
      if (ch === "discord") await discord.sendMessage(await announceChannel(), { embeds: [{ title: `📢 ${subjectOf(d)}`, description: `${d.body.slice(0, 3800)}${linkOf(d) ? `\n\n[${linkOf(d)!.label}](${linkOf(d)!.url})` : ""}`, color: 0x8b6bff, timestamp: new Date().toISOString() }] });
      else {
        // 배너는 한 줄이라 긴 내용은 빼고 제목만
        const line = d.body.trim().replace(/\s+/g, " ");
        await db.insert(t.announcements).values({ message: line.length <= 100 ? `${d.title} · ${line}` : d.title, level: d.banner?.level ?? "info", active: true, endsAt: new Date(Date.now() + (d.banner?.days ?? 7) * 86400_000) });
      }
      tally[`${ch}.sent`] = 1;
    } catch (e) { tally[`${ch}.fail`] = 1; console.error("[broadcast]", ch, e instanceof Error ? e.message : e); }
  }
}

/** 몇 명에게 가는지 (채널마다) */
export async function previewAudience(audience: BroadcastAudience, ad: boolean) {
  const w = audienceWhere(audience, ad);
  const [r] = await db.select({ all: count(), phone: sql<number>`count(${t.users.phoneEnc})::int` }).from(t.users).where(w);
  return { members: r?.all ?? 0, withPhone: r?.phone ?? 0, smsReady: smsReady() };
}

// ───── 내용 ─────
const subjectOf = (d: Pick<Draft, "title" | "ad">) => (d.ad ? `(광고) ${d.title}` : d.title);
/** 버튼 주소: "/blog/글" 처럼 적으면 우리 사이트 주소로 바꾼다 */
const linkOf = (d: Pick<Draft, "look">) => { const b = d.look?.button; if (!b?.url || !b.label.trim()) return null; const site = (process.env.MARKETING_URL || "https://audest.kr").replace(/\/$/, ""); return { label: b.label.trim(), url: !b.url.startsWith("/") ? b.url : /^\/(blog|notice|trial|pricing|tools|about|ai|shield)(\/|$|\?)/.test(b.url) ? site + b.url : appUrl(b.url) }; };
const mailHtml = (d: Pick<Draft, "body" | "look">) => { const l = linkOf(d); return `<p>${esc(d.body.trim()).replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>")}</p>${l ? button(l.url, l.label) : ""}`; };
/** 글 아래에 붙일 주소 (알림함 · 문자) */
const withLink = (d: Pick<Draft, "body" | "look">) => { const l = linkOf(d); return l ? `${d.body}\n\n${l.label}: ${l.url}` : d.body; };
/** 고른 그림이 없으면 광고는 선물, 공지는 우편함. null 이면 그림 없이 */
const mailLook = (d: Pick<Draft, "ad" | "look">): MailLook => {
  const pick = d.look?.art, art = pick === null ? undefined : pick && (MAIL_ARTS as readonly string[]).includes(pick) ? (pick as MailArt) : d.ad ? "gift" : "mail";
  return { art, footer: d.ad ? "ad" : undefined };
};
/** 관리자 화면의 미리보기 */
export const renderBroadcast = (d: Pick<Draft, "title" | "body" | "ad" | "look">) => mailLayout(subjectOf(d) || "제목", mailHtml(d), mailLook(d));
const smsText = (d: Pick<Draft, "title" | "body" | "ad" | "look">) => `${d.ad ? "(광고)" : ""}[${APP_NAME}] ${d.title}\n${withLink(d)}${d.ad ? "\n수신 거부: 계정 설정 > 알림" : ""}`.slice(0, 1000);

/** 한 사람에게 채널마다 보낸다. 결과: 채널.sent / 채널.skip / 채널.fail */
async function deliver(d: Draft, u: Who, tally: Record<string, number>) {
  const add = (k: string) => { tally[k] = (tally[k] ?? 0) + 1; };
  for (const ch of perUser(d.channels)) {
    try {
      if (ch === "inbox") await db.insert(t.userMessages).values({ userId: u.id, title: subjectOf(d), body: withLink(d) });
      else if (ch === "email") await sendMail(u.email, subjectOf(d), mailHtml(d), mailLook(d));
      else { const to = openPhone(u.phoneEnc); if (!to) { add(`${ch}.skip`); continue; } await sendSms(to, smsText(d)); }
      add(`${ch}.sent`);
    } catch (e) { add(`${ch}.fail`); console.error("[broadcast]", ch, u.id, e instanceof Error ? e.message : e); }
  }
}

// ───── 관리자 ─────
export async function createBroadcast(adminId: string, d: Draft) {
  check(d);
  if (d.channels.includes("discord")) await announceChannel();
  const audience: BroadcastAudience = d.audience.kind === "emails" ? { kind: "emails", emails: cleanEmails(d.audience.emails ?? []) } : d.audience.kind === "servers" ? { kind: "servers", ...(d.audience.nodeId ? { nodeId: d.audience.nodeId } : {}), ...(d.audience.category ? { category: d.audience.category } : {}) } : { kind: d.audience.kind };
  const people = perUser(d.channels).length > 0;
  const [r] = people ? await db.select({ n: count() }).from(t.users).where(audienceWhere(audience, d.ad)) : [{ n: 0 }];
  if (people && !r?.n) throw new Error("받을 회원이 없어요.");
  const draft = { ...d, title: d.title.trim().slice(0, 120), body: d.body.trim().slice(0, 5000) };
  const later = d.sendAt && d.sendAt.getTime() > Date.now() + 30_000 ? d.sendAt : null;
  if (later && later.getTime() > Date.now() + 60 * 86400_000) throw new Error("예약은 60일 안으로 해 주세요.");
  const counts: Record<string, number> = {};
  // 예약이면 그 시각에 워커가 올린다
  if (!later) await postOnce(draft, counts);
  const [row] = await db.insert(t.broadcasts).values({ createdBy: adminId, title: draft.title, body: draft.body, channels: d.channels, audience, ad: d.ad, banner: d.channels.includes("banner") ? d.banner ?? null : null, look: d.look ?? null, total: r?.n ?? 0, counts, sendAt: later,
    ...(people || later ? {} : { status: "DONE" as const, finishedAt: new Date() }) }).returning();
  return row!;
}
/** 보내기 전에 나에게만 (디스코드 공지 · 배너는 테스트에서 빼요) */
export async function testBroadcast(admin: { id: string; email: string }, d: Draft) {
  check(d);
  const u = await db.query.users.findFirst({ where: eq(t.users.id, admin.id), columns: { id: true, email: true, phoneEnc: true } });
  const tally: Record<string, number> = {}; await deliver({ ...d, title: `[테스트] ${d.title}` }, u!, tally); return tally;
}
export async function cancelBroadcast(id: string) {
  await db.update(t.broadcasts).set({ status: "CANCELED", finishedAt: new Date() }).where(and(eq(t.broadcasts.id, id), eq(t.broadcasts.status, "SENDING")));
}
export const listBroadcasts = () => db.select().from(t.broadcasts).orderBy(desc(t.broadcasts.createdAt)).limit(50);

// ───── 워커 ─────
const LEASE_MS = 3 * 60_000;
/** 보내는 중인 안내마다 다음 100명. 웹(보내기 직후)과 워커가 함께 불러도 한 곳만 보낸다 */
export async function runBroadcasts() {
  for (const { id } of await db.select({ id: t.broadcasts.id }).from(t.broadcasts).where(and(eq(t.broadcasts.status, "SENDING"), or(isNull(t.broadcasts.sendAt), lt(t.broadcasts.sendAt, new Date()))))) {
    // 이 안내를 잠깐 맡는다 (다른 곳이 맡고 있으면 건너뛴다)
    const [b] = await db.update(t.broadcasts).set({ leaseUntil: new Date(Date.now() + LEASE_MS) })
      .where(and(eq(t.broadcasts.id, id), eq(t.broadcasts.status, "SENDING"), or(isNull(t.broadcasts.leaseUntil), lt(t.broadcasts.leaseUntil, new Date())))).returning();
    if (!b) continue;
    try {
      // 예약한 디스코드 공지 · 배너는 처음 맡았을 때 한 번 올린다
      const once = b.channels.filter((c) => ONCE.has(c));
      if (once.length && !once.some((c) => b.counts[`${c}.sent`] || b.counts[`${c}.fail`])) {
        const tally = { ...b.counts }; await postOnce(b, tally); b.counts = tally;
        await db.update(t.broadcasts).set({ counts: tally }).where(eq(t.broadcasts.id, b.id));
      }
      if (!perUser(b.channels).length) { await db.update(t.broadcasts).set({ status: "DONE", finishedAt: new Date() }).where(eq(t.broadcasts.id, b.id)); continue; }
      const people = await db.select({ id: t.users.id, email: t.users.email, phoneEnc: t.users.phoneEnc }).from(t.users)
        .where(and(audienceWhere(b.audience, b.ad), b.cursor ? gt(t.users.id, b.cursor) : undefined)).orderBy(t.users.id).limit(BATCH);
      const tally: Record<string, number> = { ...b.counts };
      for (const [i, u] of people.entries()) {
        // 도중에 취소했으면 멈춘다
        if (i % 20 === 0 && (await db.query.broadcasts.findFirst({ where: eq(t.broadcasts.id, b.id), columns: { status: true } }))?.status !== "SENDING") break;
        await deliver(b, u, tally);
        await db.update(t.broadcasts).set({ cursor: u.id, done: sql`${t.broadcasts.done} + 1`, counts: tally, leaseUntil: new Date(Date.now() + LEASE_MS) }).where(and(eq(t.broadcasts.id, b.id), eq(t.broadcasts.status, "SENDING")));
      }
      if (people.length < BATCH) await db.update(t.broadcasts).set({ status: "DONE", finishedAt: new Date() }).where(and(eq(t.broadcasts.id, b.id), eq(t.broadcasts.status, "SENDING")));
    } finally {
      await db.update(t.broadcasts).set({ leaseUntil: null }).where(eq(t.broadcasts.id, b.id));
    }
  }
}
