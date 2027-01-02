// 사용자에게 보내는 알림 메일 모음. 같은 알림이 두 번 가지 않게 key 로 한 번만 보낸다 (discordRewardKeys 를 한 번 쓰기 표로 쓴다).
// 메일이 늦거나 실패해도 하던 일은 그대로 진행한다 (부르는 쪽은 기다리지 않아도 된다).
import { db, t, eq } from "@aude/db";
import { sendMail, button, facts, callout, small, koTime, escapeHtml as esc, type MailArt } from "./mail";
import { appUrl, accountsUrl, domainUrl } from "./env";
import { dmUser } from "./discord";

type User = { id: string; email: string; name: string; deletedAt?: Date | null; mailPrefs?: Prefs; loginAlerts?: boolean };
type Prefs = (typeof t.users.$inferSelect)["mailPrefs"] | null | undefined;
/** 사용자가 끌 수 있는 메일 종류. 결제 · 보안 · 비밀번호 · 탈퇴 메일은 끌 수 없다 */
/** marketing(광고성 정보)은 받기로 한 사람에게만 (기본 꺼짐, 정보통신망법 제50조) */
export type MailKind = "expiry" | "support" | "events" | "marketing" | "server";
export const wantsMail = (u: { mailPrefs?: Prefs }, kind: MailKind) => (kind === "marketing" ? u.mailPrefs?.marketing === true : u.mailPrefs?.[kind] !== false);

/** key 가 처음이면 true (그 뒤로는 false) */
export async function once(key: string): Promise<boolean> {
  const [row] = await db.insert(t.discordRewardKeys).values({ key }).onConflictDoNothing().returning();
  return !!row;
}

async function send(u: User, art: MailArt, subject: string, html: string, inbox?: { title: string; body: string }, kind?: MailKind | "login", dm = true) {
  if (u.deletedAt || u.email.endsWith("@deleted.invalid")) return;
  // 받은 알림함에는 늘 남기고, 메일은 끈 종류면 보내지 않는다
  if (inbox) await db.insert(t.userMessages).values({ userId: u.id, title: inbox.title, body: inbox.body }).catch(() => undefined);
  // 디스코드를 연동했으면 DM 으로도 (메일의 첫 버튼을 그대로)
  if (dm) void dmUser(u.id, { title: inbox?.title ?? subject, body: inbox?.body ?? subject, link: /href="([^"]+)"/.exec(html)?.[1]?.replace(/&amp;/g, "&"), kind: kind === "marketing" ? "events" : kind });
  if (kind === "login" ? u.loginAlerts === false : kind && !wantsMail(u, kind)) return;
  await sendMail(u.email, subject, html, { art, footer: kind ? "notice" : undefined }).catch((e) => console.error("[mail]", subject, e instanceof Error ? e.message : e));
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const p = (s: string) => `<p>${s}</p>`;
const day = (d: Date) => esc(d.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" }));
const time = (d: Date) => esc(koTime(d));
const pts = (n: number) => `${n.toLocaleString("ko-KR")}점`;

export const notices = {
  storageUnpaid: (u: User, info: { amount: number; days: number }) => send(u, "receipt", "저장소 요금을 낼 포인트가 모자라요",
    p(`저장소 요금 ${info.amount.toLocaleString()}원이 밀려 있어요. 포인트를 충전하면 자동으로 내요.`) +
    p(`${info.days}일 동안 내지 않으면 새 파일을 올릴 수 없어요. 이미 올린 파일은 지우지 않고, 계속 받을 수 있어요.`) +
    button(appUrl("/points"), "포인트 충전하기")),

  /** 체험 기간에 가입: 서버는 아직 못 만든다 */
  welcomeEarly: (u: User, maxKrw: number | null) => !maxKrw ? send(u, "welcome", "가입을 환영해요",
    p(`${esc(u.name)}님, Audest에 가입해 주셔서 고마워요.`) +
    p("서버가 열리면 바로 만들 수 있어요. 휴대폰 인증을 미리 해 두면 더 빨라요.") +
    button(appUrl("/account"), "내 계정 보기")) : send(u, "gift", "가입을 환영해요",
    p(`${esc(u.name)}님, Audest에 가입해 주셔서 고마워요.`) +
    p("첫 유료 서버를 1개월 무료로 쓸 수 있는 혜택을 준비해 뒀어요.") +
    p(`서버가 열리면 30일 ${won(maxKrw)} 이하 서버를 골라서 바로 쓸 수 있어요. 휴대폰 인증을 미리 해 두면 더 빨라요.`) +
    button(appUrl("/trial"), "혜택 보기")),

  welcome: (u: User) => send(u, "welcome", "가입을 환영해요",
    p(`${esc(u.name)}님, Audest에 가입해 주셔서 고마워요.`) +
    p("마인크래프트 서버 하나는 무료로 열 수 있어요. 7일마다 연장 버튼만 누르면 계속 무료예요.") +
    p("처음 사는 유료 서버는 반값이에요. 휴대폰 인증을 하면 결제할 때 자동으로 붙어요.") +
    button(appUrl("/order?mode=free&line=MINECRAFT"), "무료 서버 만들기")),

  newLogin: (u: User, info: { ip: string; device: string; at: Date }) => send(u, "secure", "새 기기에서 로그인했어요",
    p("처음 보는 기기에서 내 계정으로 로그인했어요.") +
    facts([["기기", esc(info.device)], ["IP", esc(info.ip)], ["시각", time(info.at)]]) +
    p("본인이 맞으면 이 메일은 무시해도 돼요. 본인이 아니면 바로 비밀번호를 바꾸고 로그인한 기기를 모두 로그아웃해 주세요.") +
    button(accountsUrl("/account?tab=security"), "보안 설정 열기"), undefined, "login"),

  domainExpiring: (u: User, i: { name: string; zoneId: string; days: number; price: number; short: number }) => send(u, "expire", `${i.name} 도메인이 ${i.days}일 뒤에 만료돼요`,
    p(`${esc(i.name)} 도메인의 기간이 ${i.days}일 남았어요. 만료되면 사이트와 메일이 멈추고, 시간이 지나면 다른 사람이 살 수 있어요.`) +
    facts([["도메인", esc(i.name)], ["남은 기간", `${i.days}일`], ["1년 연장", won(i.price)]]) +
    p(i.short ? `자동 연장을 켜 두셨지만 포인트가 ${i.short.toLocaleString("ko-KR")}점 모자라요. 충전하시면 자동으로 연장돼요.` : "아래 버튼을 누르면 바로 연장할 수 있어요.") +
    button(domainUrl(`/domains/${i.zoneId}?tab=care`), "연장하기"), { title: "도메인 만료 예정", body: `${i.name} 도메인이 ${i.days}일 뒤에 만료돼요.` }, "expiry"),
  domainRenewed: (u: User, i: { name: string; zoneId: string; until: Date; pending: boolean }) => send(u, "domain", `${i.name} 도메인을 연장했어요`,
    p(i.pending ? `${esc(i.name)} 도메인의 연장 결제를 확인했어요. 담당자가 하루 이틀 안에 처리할게요.` : `${esc(i.name)} 도메인을 연장했어요.`) +
    facts([["도메인", esc(i.name)], ["새 만료일", day(i.until)]]) + button(domainUrl(`/domains/${i.zoneId}?tab=care`), "도메인 보기"), { title: "도메인 연장", body: `${i.name} 도메인을 연장했어요.` }),
  domainTransferCode: (u: User, i: { name: string; zoneId: string }) => send(u, "shield", `${i.name} 도메인의 인증 코드를 요청했어요`,
    p(`${esc(i.name)} 도메인을 다른 업체로 옮길 때 쓰는 인증 코드를 요청하셨어요.`) + p("본인이 한 일이 아니면 바로 비밀번호를 바꾸고 이전 잠금을 켜 주세요.") + button(domainUrl(`/domains/${i.zoneId}?tab=care`), "도메인 보호 열기")),

  autoRenewed: (u: User, info: { name: string; points: number; until: Date; label?: string }) => send(u, "server", "서버를 자동으로 연장했어요",
    p(`"${esc(info.name)}" 서버를 30일 연장했어요. 따로 하실 일은 없어요.`) +
    facts([["쓴 포인트", pts(info.points)], ...(info.label ? [["할인", esc(info.label)] as [string, string]] : []), ["새 만료일", day(info.until)]]) +
    button(appUrl("/servers"), "내 서버 보기"),
    { title: "자동 연장", body: `"${info.name}" 서버를 포인트로 30일 연장했어요.` }, "expiry"),

  autoRenewFailed: (u: User, info: { name: string; need: number; have: number; expiresAt: Date }) => send(u, "expire", "포인트가 모자라서 자동 연장을 못 했어요",
    p(`"${esc(info.name)}" 서버를 자동으로 연장하려고 했는데 포인트가 모자랐어요.`) +
    facts([["필요한 포인트", pts(info.need)], ["지금 포인트", pts(info.have)], ["만료", time(info.expiresAt)]]) +
    p("만료되기 전에 포인트를 충전하면 자동으로 연장돼요. 바로 결제해서 연장할 수도 있어요.") +
    button(appUrl("/servers"), "연장하기"),
    { title: "자동 연장 실패", body: `포인트가 모자라서 "${info.name}" 서버를 자동으로 연장하지 못했어요.` }, "expiry"),

  crashExplained: (u: User, info: { serverId: string; name: string; summary: string; fix: string; restarted: boolean }) => send(u, "crash", `"${info.name}" 서버가 멈췄어요`,
    p(`"${esc(info.name)}" 서버가 갑자기 꺼졌어요.${info.restarted ? " 자동으로 다시 켰어요." : ""}`) +
    callout(`<b>AI가 로그를 읽어 봤어요</b><br>${esc(info.summary)}`) +
    (info.fix ? p(`<b>이렇게 해 보세요</b><br>${esc(info.fix).replace(/\n/g, "<br>")}`) : "") +
    button(appUrl(`/servers/${info.serverId}`), "서버 열기") +
    small("AI 설명은 틀릴 수 있어요. 콘솔에서 로그를 직접 확인할 수 있고, 이 메일은 서버 설정에서 끌 수 있어요."),
    { title: "서버 멈춤", body: `"${info.name}" 서버가 멈췄어요. ${info.summary}` }, "server", false),

  rewardCoupon: (u: User, info: { title: string; percent: number; code: string; days: number }) => send(u, "gift", `${info.title} 쿠폰을 드렸어요`,
    p(`${esc(info.title)} 이벤트에 참여해 주셔서 고마워요. 유료 서버 ${info.percent}% 할인 쿠폰을 드렸어요.`) +
    facts([["할인", `${info.percent}%`], ["쿠폰 번호", esc(info.code)], ["사용 기간", `${info.days}일`]]) +
    p("결제할 때 가장 큰 할인 하나가 자동으로 붙어요.") +
    button(appUrl("/event"), "내 쿠폰 보기"), undefined, "events"),

  /** 관리자가 직접 준 쿠폰 */
  giftCoupon: (u: User, info: { off: string; code: string; until: Date | null }) => send(u, "gift", `${info.off} 할인 쿠폰이 도착했어요`,
    p(`${esc(u.name)}님, 서버를 살 때 쓸 수 있는 쿠폰을 드렸어요.`) +
    facts([["할인", esc(info.off)], ["쿠폰 번호", esc(info.code)], ...(info.until ? [["사용 기간", `${day(info.until)}까지`] as [string, string]] : [])]) +
    p("결제할 때 가장 큰 할인 하나가 자동으로 붙어요.") +
    button(appUrl("/event"), "내 쿠폰 보기"), { title: "쿠폰 도착", body: `${info.off} 할인 쿠폰 ${info.code}을 드렸어요. 결제할 때 자동으로 붙어요.` }, "events"),

  ticketAnswered: (u: User, info: { ticketId: string; subject: string }) => send(u, "mail", "고객지원 답변이 왔어요",
    p(`"${esc(info.subject)}" 문의에 답변이 등록됐어요.`) + button(appUrl(`/support/${info.ticketId}`), "답변 보기"), undefined, "support"),

  accountDeleted: (email: string, name: string) => sendMail(email, "회원 탈퇴가 끝났어요",
    p(`${esc(name)}님, 그동안 Audest를 써 주셔서 고마워요.`) +
    p("계정과 서버, 개인정보를 지웠어요. 결제 기록은 전자상거래법에 따라 5년 동안 이름 · 이메일 없이 보관해요.") +
    p("다시 오시면 언제든 새로 가입할 수 있어요."), { art: "mail" }).catch(() => undefined),
};

export const userById = (id: string) => db.query.users.findFirst({ where: eq(t.users.id, id) });
