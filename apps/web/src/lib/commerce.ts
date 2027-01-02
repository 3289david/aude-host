// 대시보드 AI 채팅 전용 도구: 채팅 하나로 계정 · 결제 · 서버 · 백업 · 도메인 · 웹사이트 · 알림 · 연동 · 팀을 다 한다.
// API 토큰(MCP)으로는 쓸 수 없다. 돈이 들거나 무언가를 바꾸는 일은 사용자가 내용을 보고 "예"를 눌러야 한다.
// 카드 결제 · 외부 계정 연동 · 휴대폰 인증은 그 화면에서 사용자가 직접 해야 하므로 링크를 준다.
import { db, t, eq, and, asc, desc } from "@aude/db";
import { createOrder, quote, cancelOrder, type OrderType } from "@aude/core/billing";
import type { OrderPayload } from "@aude/db/schema";
import { extendServer, FREE_PERIOD_DAYS } from "@aude/core/provisioning";
import { searchDomains, quoteDomains } from "@aude/core/registrar";
import { addZone } from "@aude/core/zones";
import { serversOf } from "@aude/core/phoneIvr";
import { createFreeServer, freeUsage, SMALL_FREE } from "@aude/core/freeServer";
import { createFreeSite, listFreeSites } from "@aude/core/freeSites";
import { setAutoRenew } from "@aude/core/autoRenew";
import { tiersFor } from "@aude/core/tiers";
import { logActivity } from "@aude/core/activity";
import { domainUrl } from "@aude/core/env";
import { ops } from "@aude/core/serverOps";
import { deleteServer } from "@aude/core/provisioning";
import { createWorkspace, inviteMember, workspaceTarget } from "@aude/core/workspaces";
import { requireServer } from "@/lib/http";
import type { Actor } from "@/lib/mcp";

type User = typeof t.users.$inferSelect;
const won = (n: number) => `${n.toLocaleString()}원`;
const ram = (mb: number) => (mb < 1024 ? `${mb}MB` : `${+(mb / 1024).toFixed(1)}GB`);
const KIND: Record<string, string> = { MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", GAME: "게임 서버", APP: "앱 · 웹사이트", DATABASE: "데이터베이스", LAVALINK: "라바링크", VOICE: "음성 서버", GENERAL: "VPS" };
const SELL = ["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "APP", "DATABASE", "GAME"];
const pay = { type: "string", enum: ["points", "card"], description: "points: 포인트로 바로 결제, card: 카드 결제 화면 링크. 사용자가 말하지 않으면 포인트가 충분할 때 points" };
const server = { type: "string", description: "서버 ID 또는 이름" };
const MAIL = { expiry: "만료 알림 메일", support: "고객지원 답변 메일", events: "이벤트 메일", server: "서버 문제 메일", marketing: "광고성 소식" } as const;

export const SHOP_TOOLS = [
  // ── 보기 (바로 한다) ──
  { name: "account_summary", description: "포인트, 이메일 · 휴대폰 인증, 연동한 계정(디스코드 · 구글 · GitHub), 무료 서버 사용 수, 결제 기다리는 주문, 알림 설정, 원격 관리 설정을 보여 줘요.", inputSchema: { type: "object", properties: {} } },
  { name: "list_plans", description: "서버 종류별 요금제(무료 포함)와 고를 수 있는 서버 종류(eggId)를 보여 줘요. 서버를 만들거나 업그레이드하기 전에 꼭 불러.", inputSchema: { type: "object", properties: { category: { type: "string", enum: SELL } } } },
  { name: "list_orders", description: "최근 주문 · 결제 내역을 보여 줘요.", inputSchema: { type: "object", properties: {} } },
  { name: "search_domain", description: "도메인 이름을 살 수 있는지와 1년 가격을 찾아요. 예: mysite 또는 mysite.kr", inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
  { name: "charge_points", description: "포인트 충전 결제 화면 링크를 만들어요 (1,000 이상).", inputSchema: { type: "object", properties: { points: { type: "integer", minimum: 1000, maximum: 1000000 } }, required: ["points"] } },
  { name: "connect_link", description: "직접 눌러야 하는 화면 링크를 줘요: 디스코드 · 구글 · GitHub · 카카오 · 네이버 계정 연동, 휴대폰 · 이메일 인증, 텔레그램 · 문자 원격 관리 연결, 비밀번호 · 2단계 인증.", inputSchema: { type: "object", properties: { what: { type: "string", enum: ["discord", "google", "github", "kakao", "naver", "phone", "email", "telegram", "sms", "security"] } }, required: ["what"] } },
  // ── 바꾸기 (확인 받고 한다) ──
  { name: "create_free_server", description: "무료 서버를 만들어요. planId 는 list_plans 의 무료 요금제.", inputSchema: { type: "object", properties: { planId: { type: "string" }, name: { type: "string", maxLength: 60 }, eggId: { type: "string" } }, required: ["planId", "name"] } },
  { name: "order_server", description: "유료 서버를 사서 바로 만들어요 (30일). memoryMb 는 list_plans 의 요금제 크기.", inputSchema: { type: "object", properties: { eggId: { type: "string" }, memoryMb: { type: "integer" }, name: { type: "string", maxLength: 60 }, pay }, required: ["eggId", "memoryMb", "name"] } },
  { name: "upgrade_server", description: "유료 서버의 RAM 을 더 큰 요금제로 올려요 (남은 기간만큼만 계산).", inputSchema: { type: "object", properties: { server, memoryMb: { type: "integer" }, pay }, required: ["server", "memoryMb"] } },
  { name: "renew_server", description: "서버 기간을 늘려요. 무료 서버는 무료로 7일(끝나기 2일 전부터), 유료 서버는 30일 결제.", inputSchema: { type: "object", properties: { server, pay }, required: ["server"] } },
  { name: "set_auto_renew", description: "유료 서버를 포인트로 자동 연장할지 정해요.", inputSchema: { type: "object", properties: { server, on: { type: "boolean" } }, required: ["server", "on"] } },
  { name: "server_option", description: "서버 설정: auto_restart(갑자기 꺼지면 다시 켜기), auto_backup(하루 한 번 백업), rename(이름 바꾸기).", inputSchema: { type: "object", properties: { server, option: { type: "string", enum: ["auto_restart", "auto_backup", "rename"] }, on: { type: "boolean" }, name: { type: "string", maxLength: 60 } }, required: ["server", "option"] } },
  { name: "buy_domain", description: "도메인을 사요. search_domain 으로 먼저 확인해.", inputSchema: { type: "object", properties: { domain: { type: "string" }, years: { type: "integer", minimum: 1, maximum: 10 }, pay }, required: ["domain"] } },
  { name: "add_domain", description: "이미 가진 도메인(다른 곳에서 산 것)을 Audest 에 넣어요. 넣은 뒤 네임서버를 바꾸라고 안내해.", inputSchema: { type: "object", properties: { domain: { type: "string" } }, required: ["domain"] } },
  { name: "create_free_website", description: "웹호스팅(무료, HTML 파일 올리는 정적 사이트)을 만들어요. 1명당 1개.", inputSchema: { type: "object", properties: { name: { type: "string", description: "주소에 쓸 이름 (영문 · 숫자 · -)" } }, required: ["name"] } },
  { name: "notification_settings", description: "알림 켜고 끄기: discord_dm(디스코드 DM 알림), expiry(만료) · support(답변) · events(쿠폰) · server(서버 문제) · marketing(광고) 메일.", inputSchema: { type: "object", properties: { kind: { type: "string", enum: ["discord_dm", "expiry", "support", "events", "server", "marketing"] }, on: { type: "boolean" } }, required: ["kind", "on"] } },
  { name: "remote_channel", description: "다른 곳에서 서버 관리 켜고 끄기: sms(문자), telegram, discord, mcp(Claude · Cursor 같은 AI 도구).", inputSchema: { type: "object", properties: { channel: { type: "string", enum: ["sms", "telegram", "discord", "mcp"] }, on: { type: "boolean" } }, required: ["channel", "on"] } },
  { name: "cancel_order", description: "결제 기다리는 주문을 취소해요. order 는 list_orders 의 id.", inputSchema: { type: "object", properties: { order: { type: "string" } }, required: ["order"] } },
  { name: "list_backups", description: "서버 백업 목록을 보여 줘요 (되돌리기 · 받기 전에).", inputSchema: { type: "object", properties: { server }, required: ["server"] } },
  { name: "backup_download", description: "백업 파일 받기 링크를 만들어요. backup 은 list_backups 의 id.", inputSchema: { type: "object", properties: { server, backup: { type: "string" } }, required: ["server", "backup"] } },
  { name: "restore_backup", description: "서버를 백업 때 상태로 되돌려요. backup 은 list_backups 의 id.", inputSchema: { type: "object", properties: { server, backup: { type: "string" } }, required: ["server", "backup"] } },
  { name: "reinstall_server", description: "서버를 처음 상태로 다시 설치해요 (파일이 지워져요).", inputSchema: { type: "object", properties: { server }, required: ["server"] } },
  { name: "delete_server", description: "서버를 지워요. 되돌릴 수 없어요.", inputSchema: { type: "object", properties: { server }, required: ["server"] } },
  { name: "create_workspace", description: "팀 · 회사용 워크스페이스를 새로 만들어요.", inputSchema: { type: "object", properties: { name: { type: "string", maxLength: 40 } }, required: ["name"] } },
  { name: "invite_member", description: "지금 워크스페이스에 사람을 이메일로 초대해요.", inputSchema: { type: "object", properties: { email: { type: "string" }, role: { type: "string", enum: ["ADMIN", "MEMBER", "BILLING", "VIEWER"] } }, required: ["email"] } },
  { name: "open_ticket", description: "사람(상담원)에게 문의를 남겨요. 환불 · 결제 확인 · 장애처럼 AI 가 처리할 수 없는 일.", inputSchema: { type: "object", properties: { subject: { type: "string", maxLength: 100 }, body: { type: "string", maxLength: 3000 }, server }, required: ["subject", "body"] } },
] as const;

/** 돈이 들거나 무언가를 바꾸는 일: 사용자 확인을 받는다 */
export const SHOP_CONFIRM = new Set(["create_free_server", "order_server", "upgrade_server", "renew_server", "set_auto_renew", "server_option", "buy_domain", "add_domain", "create_free_website", "notification_settings", "remote_channel", "cancel_order", "open_ticket", "restore_backup", "reinstall_server", "delete_server", "create_workspace", "invite_member"]);
export const isShopTool = (name: string) => SHOP_TOOLS.some((x) => x.name === name);

async function findServer(user: User, q: unknown, ownerOnly = true) {
  const key = String(q ?? "").trim(), low = key.toLowerCase();
  if (!key) throw new Error("server 를 알려 주세요.");
  const list = await serversOf(user.id);
  const hit = list.find((s) => s.id === key) ?? list.find((s) => s.name.toLowerCase() === low) ?? (() => { const f = list.filter((s) => s.name.toLowerCase().includes(low)); return f.length === 1 ? f[0] : undefined; })();
  const sv = hit ? await db.query.servers.findFirst({ where: eq(t.servers.id, hit.id), with: { plan: true } }) : null;
  if (!sv || (ownerOnly && sv.ownerId !== user.id)) throw new Error(`'${key}' 서버를 찾지 못했어요. 결제 · 설정은 서버 주인만 할 수 있어요.`);
  return sv;
}
const poolOf = (id: string | null) => (id ? db.query.resourcePools.findFirst({ where: eq(t.resourcePools.id, id) }) : Promise.resolve(undefined));
const plan = (id: unknown) => db.query.plans.findFirst({ where: eq(t.plans.id, String(id ?? "")) });
const egg = (id: unknown) => db.query.eggs.findFirst({ where: eq(t.eggs.id, String(id ?? "")) });
const payOf = (a: Record<string, unknown>) => (a.pay === "card" ? "card" : "points");
const tierOf = (category: string, mb: unknown) => { const l = tiersFor(category); return l.find((x) => x.memoryMb === Number(mb)) ?? l.find((x) => x.memoryMb >= Number(mb)); };

/** 확인 카드에 보일 한 줄: 무엇을 얼마에 하는지 */
export async function shopSummary(user: User, tool: string, a: Record<string, unknown>): Promise<string> {
  const by = payOf(a) === "card" ? "카드로 결제" : "포인트로 결제";
  const price = async (type: OrderType, payload: OrderPayload) => { const n = await quote(user.id, type, payload).catch(() => null); return n === null ? "" : ` · ${won(n)}`; };
  switch (tool) {
    case "create_free_server": { const p = await plan(a.planId); return `무료 ${KIND[p?.category ?? ""] ?? ""} 서버 '${a.name}' 만들기${p ? ` · RAM ${ram(p.memoryMb)}` : ""}`; }
    case "order_server": {
      const e = await egg(a.eggId), tr = e ? tierOf(e.category, a.memoryMb) : undefined;
      return e && tr ? `${e.name} 서버 '${a.name}' · ${tr.name} RAM ${ram(tr.memoryMb)} · 30일${await price("POOL", { eggId: e.id, memoryMb: tr.memoryMb, diskMb: tr.diskMb, cpuPercent: tr.cpuPercent })} · ${by}` : `서버 '${a.name}' 사기`;
    }
    case "upgrade_server": {
      const sv = await findServer(user, a.server).catch(() => null), pool = await poolOf(sv?.poolId ?? null);
      return sv && pool ? `'${sv.name}' RAM ${ram(pool.memoryMb)} → ${ram(Number(a.memoryMb))}${await price("POOL_UPGRADE", { poolId: pool.id, memoryMb: Number(a.memoryMb), cpuPercent: pool.cpuPercent })} · ${by}` : `'${a.server}' 업그레이드`;
    }
    case "renew_server": {
      const sv = await findServer(user, a.server).catch(() => null);
      if (!sv) return `'${a.server}' 서버 연장`;
      if (sv.plan.isFree) return `무료 서버 '${sv.name}' ${FREE_PERIOD_DAYS}일 연장`;
      return `'${sv.name}' 30일 연장${await price(sv.poolId ? "POOL_RENEWAL" : "RENEWAL", sv.poolId ? { poolId: sv.poolId } : { serverId: sv.id })} · ${by}`;
    }
    case "set_auto_renew": return `'${a.server}' 포인트 자동 연장 ${a.on ? "켜기" : "끄기"}`;
    case "server_option": return a.option === "rename" ? `'${a.server}' 이름을 '${a.name}' 로 바꾸기` : `'${a.server}' ${a.option === "auto_restart" ? "자동 복구" : "자동 백업"} ${a.on ? "켜기" : "끄기"}`;
    case "buy_domain": {
      const years = Math.max(1, Math.min(10, Number(a.years) || 1));
      const q = await quoteDomains([String(a.domain ?? "")]).catch(() => null);
      const total = q?.plans.find((p) => p.years === years)?.total;
      return `도메인 ${a.domain} ${years}년${total ? ` · ${won(total)}` : ""} · ${by}`;
    }
    case "add_domain": return `가진 도메인 ${a.domain} 을 Audest 에 넣기`;
    case "create_free_website": return `웹호스팅 사이트 '${a.name}' 만들기`;
    case "notification_settings": return `${a.kind === "discord_dm" ? "디스코드 DM 알림" : MAIL[a.kind as keyof typeof MAIL] ?? a.kind} ${a.on ? "켜기" : "끄기"}`;
    case "remote_channel": return `${({ sms: "문자", telegram: "텔레그램", discord: "디스코드", mcp: "AI 도구(MCP)" } as Record<string, string>)[String(a.channel)]}로 서버 관리 ${a.on ? "켜기" : "끄기"}`;
    case "cancel_order": return "결제 기다리는 주문 취소";
    case "open_ticket": return `상담원에게 문의 남기기: ${String(a.subject ?? "").slice(0, 60)}`;
    case "restore_backup": return `'${a.server}' 를 백업 때 상태로 되돌리기 (지금 파일이 바뀌어요)`;
    case "reinstall_server": return `'${a.server}' 다시 설치하기 (파일이 처음 상태로 돌아가요)`;
    case "delete_server": return `'${a.server}' 서버 지우기 · 되돌릴 수 없어요`;
    case "create_workspace": return `워크스페이스 '${a.name}' 만들기`;
    case "invite_member": return `${a.email} 을 ${({ ADMIN: "관리자", MEMBER: "멤버", BILLING: "결제 담당", VIEWER: "보기만" } as Record<string, string>)[String(a.role ?? "MEMBER")] ?? "멤버"}로 초대하기`;
  }
  return tool;
}

/** 주문을 만들고, 포인트로 냈으면 끝, 카드면 결제 화면 링크 */
async function order(user: User, type: OrderType, payload: OrderPayload, how: "points" | "card", label: string) {
  if (!user.emailVerifiedAt && process.env.DEMO_MODE !== "true") throw new Error("이메일 인증을 먼저 해 주세요. [인증하기](/verify)");
  const price = await quote(user.id, type, { ...payload });
  if (how === "points" && user.points < price) {
    throw new Error(`포인트가 모자라요 (필요 ${won(price)}, 지금 ${user.points.toLocaleString()}P). 카드로 결제하거나 포인트를 충전해 달라고 말해 주세요.`);
  }
  if (how === "card" && process.env.PAYMENT_REQUIRES_PHONE === "true" && !user.phoneVerifiedAt) throw new Error("결제 전 휴대폰 본인인증이 필요해요. [인증하기](/verify)");
  const o = await createOrder({ userId: user.id, type, method: how === "points" ? "POINTS" : "CARD", payload });
  if (o.status === "PENDING") return `${label} 주문을 만들었어요 (${won(o.amountKrw)}). 결제 화면에서 결제하면 바로 처리돼요: [결제하러 가기](/orders/${o.id})`;
  const done = await db.query.orders.findFirst({ where: eq(t.orders.id, o.id) });
  const sid = done?.payload.serverId;
  return `${label} 결제를 마쳤어요 (${won(o.amountKrw)}, 포인트).${sid ? ` [서버 열기](/servers/${sid})` : ""}`;
}

const LINKS: Record<string, [string, string]> = {
  discord: ["/api/auth/discord?next=/dashboard", "디스코드 연동하기"], google: ["/api/auth/google?next=/dashboard", "구글 연동하기"], github: ["/api/auth/github", "GitHub 연동하기"],
  kakao: ["/api/auth/kakao?next=/dashboard", "카카오 연동하기"], naver: ["/api/auth/naver?next=/dashboard", "네이버 연동하기"],
  phone: ["/verify?next=/dashboard", "휴대폰 인증하기"], email: ["/verify?next=/dashboard", "이메일 인증하기"],
  telegram: ["/phone", "텔레그램 연결하기"], sms: ["/phone", "문자 관리 설정하기"], security: ["/account?tab=security", "보안 설정 열기"],
};

export async function callShopTool(user: User, actor: Actor, name: string, a: Record<string, unknown>): Promise<string> {
  if (actor.via !== "assistant") throw new Error("이 도구는 대시보드 AI 채팅에서만 쓸 수 있어요.");
  // 늘 최신 포인트 · 인증 상태로
  const me = (await db.query.users.findFirst({ where: eq(t.users.id, user.id) })) ?? user;
  const ws = () => workspaceTarget(actor.space ?? null, me);
  const done = (action: string, meta: Record<string, unknown> = {}, serverId?: string) => logActivity({ userId: me.id, serverId: serverId ?? null, action, meta: { via: "assistant", ...meta } });

  switch (name) {
    case "account_summary": {
      const f = await freeUsage(me.id);
      const pending = await db.select({ id: t.orders.id, type: t.orders.type, amountKrw: t.orders.amountKrw }).from(t.orders).where(and(eq(t.orders.userId, me.id), eq(t.orders.status, "PENDING"))).orderBy(desc(t.orders.createdAt)).limit(5);
      const sites = await listFreeSites(me.id).catch(() => []);
      const r = me.remote ?? {};
      return [
        `포인트: ${me.points.toLocaleString()}P (1P = 1원)`,
        `이메일 인증: ${me.emailVerifiedAt ? "완료" : "안 함"} · 휴대폰 인증: ${me.phoneVerifiedAt ? "완료" : "안 함"}`,
        `연동: 디스코드 ${me.discordId ? "됨" : "안 됨"} · 구글 ${me.googleId ? "됨" : "안 됨"} · GitHub ${me.githubId ? "됨" : "안 됨"}`,
        `무료 서버: 마크 ${f.mc}개 · 작은 서버 ${f.small}개 사용 중 (마크 1개 또는 작은 서버 ${SMALL_FREE}개 중 하나) · 무료 웹사이트 ${sites.length}개`,
        `알림: 디스코드 DM ${me.discordNotify ? "켜짐" : "꺼짐"} · 메일 ${Object.entries(MAIL).map(([k, v]) => `${v} ${(k === "marketing" ? me.mailPrefs?.marketing === true : me.mailPrefs?.[k as "expiry"] !== false) ? "켜짐" : "꺼짐"}`).join(", ")}`,
        `원격 관리: 문자 ${r.sms === false ? "꺼짐" : "켜짐"} · 텔레그램 ${r.telegram === false ? "꺼짐" : "켜짐"} · 디스코드 ${r.discord === false ? "꺼짐" : "켜짐"} · MCP ${r.mcp === false ? "꺼짐" : "켜짐"}`,
        pending.length ? `결제 기다리는 주문: ${pending.map((o) => `${o.type} ${won(o.amountKrw)} (id ${o.id}) → /orders/${o.id}`).join(", ")}` : "결제 기다리는 주문: 없음",
      ].join("\n");
    }
    case "list_plans": {
      const cats = a.category ? [String(a.category)] : SELL;
      const free = await db.select().from(t.plans).where(and(eq(t.plans.active, true), eq(t.plans.isFree, true))).orderBy(asc(t.plans.category));
      const eggs = await db.select({ id: t.eggs.id, name: t.eggs.name, category: t.eggs.category }).from(t.eggs).where(eq(t.eggs.enabled, true));
      return cats.map((c) => {
        const f = free.filter((p) => p.category === c);
        const tiers = tiersFor(c);
        return [
          `## ${KIND[c] ?? c}`,
          ...f.map((p) => `- 무료 · RAM ${ram(p.memoryMb)} · CPU ${p.cpuPercent / 100}코어 · 저장 ${ram(p.diskMb)} (planId: ${p.id})`),
          `- 유료 30일: ${tiers.slice(0, 8).map((x) => `${x.name} ${ram(x.memoryMb)} ${won(x.priceKrw)} (memoryMb ${x.memoryMb}, ${x.fit})`).join(" / ")}`,
          `종류: ${eggs.filter((e) => e.category === c).slice(0, 10).map((e) => `${e.name} (eggId: ${e.id})`).join(", ") || "없음"}`,
        ].join("\n");
      }).join("\n\n");
    }
    case "list_orders": {
      const os = await db.select().from(t.orders).where(eq(t.orders.userId, me.id)).orderBy(desc(t.orders.createdAt)).limit(10);
      return os.length ? os.map((o) => `- ${o.type} ${won(o.amountKrw)} · ${o.status} · ${o.createdAt.toLocaleDateString("ko-KR")} (id ${o.id})`).join("\n") : "주문이 없어요.";
    }
    case "search_domain": {
      const r = await searchDomains(String(a.name ?? ""));
      const st = { available: "살 수 있어요", taken: "이미 누가 써요", unknown: "확인 못 함", added: "이미 등록됨" } as const;
      return r.length ? r.map((d) => `- ${d.domain}: ${st[d.status]}${d.status === "available" && d.priceKrw ? ` · 1년 ${won(d.priceKrw)}${d.renewKrw ? ` (연장 ${won(d.renewKrw)})` : ""}` : ""}`).join("\n") : "찾은 도메인이 없어요.";
    }
    case "charge_points": {
      const points = Math.floor(Number(a.points) || 0);
      return order(me, "POINT_CHARGE", { points }, "card", `${points.toLocaleString()}P 충전`);
    }
    case "connect_link": {
      const [href, label] = LINKS[String(a.what)] ?? ["/account", "계정 설정 열기"];
      return `이건 그 화면에서 직접 눌러야 해요: [${label}](${href})`;
    }
    case "create_free_server": {
      const s = await createFreeServer(me, { planId: String(a.planId ?? ""), name: String(a.name ?? "").trim().slice(0, 60) || "내 서버", eggId: a.eggId ? String(a.eggId) : undefined }, await ws());
      return `무료 서버 '${s.name}' 를 만들었어요. 설치가 끝나면 켤 수 있어요. [서버 열기](/servers/${s.id})`;
    }
    case "order_server": {
      const e = await egg(a.eggId);
      if (!e?.enabled) throw new Error("서버 종류를 찾지 못했어요. list_plans 로 eggId 를 확인해 주세요.");
      const tr = tierOf(e.category, a.memoryMb);
      if (!tr) throw new Error("요금제 크기를 찾지 못했어요. list_plans 로 확인해 주세요.");
      const nm = String(a.name ?? "").trim().slice(0, 60) || "내 서버";
      return order(me, "POOL", { eggId: e.id, memoryMb: tr.memoryMb, diskMb: tr.diskMb, cpuPercent: tr.cpuPercent, serverName: nm, workspaceId: (await ws()) ?? undefined }, payOf(a), `${e.name} 서버 '${nm}'`);
    }
    case "upgrade_server": {
      const sv = await findServer(me, a.server);
      if (sv.plan.isFree) throw new Error("무료 서버는 유료 서버를 새로 사서 옮겨야 해요. 원하는 크기를 말하면 바로 만들어 줄게요.");
      const pool = await poolOf(sv.poolId);
      if (!pool) return `이 서버는 서버 화면에서 업그레이드해요: [업그레이드](/servers/${sv.id}?tab=plan)`;
      const want = tierOf(sv.category, a.memoryMb);
      if (!want || want.memoryMb <= pool.memoryMb) throw new Error(`지금보다 큰 크기를 골라 주세요. 지금은 RAM ${ram(pool.memoryMb)} 이에요.`);
      return order(me, "POOL_UPGRADE", { poolId: pool.id, memoryMb: want.memoryMb, cpuPercent: Math.max(want.cpuPercent, pool.cpuPercent) }, payOf(a), `'${sv.name}' ${ram(want.memoryMb)} 업그레이드`);
    }
    case "renew_server": {
      const sv = await findServer(me, a.server);
      if (sv.plan.isFree) {
        if (sv.expiresAt.getTime() - Date.now() > 2 * 86400_000) throw new Error(`무료 서버는 끝나기 2일 전부터 연장할 수 있어요. 지금은 ${sv.expiresAt.toLocaleDateString("ko-KR")} 까지예요.`);
        if (sv.status === "DELETED") throw new Error("삭제된 서버예요.");
        await extendServer(sv.id, FREE_PERIOD_DAYS, me.id, "free-renew");
        return `'${sv.name}' 를 ${FREE_PERIOD_DAYS}일 늘렸어요.`;
      }
      return sv.poolId ? order(me, "POOL_RENEWAL", { poolId: sv.poolId }, payOf(a), `'${sv.name}' 30일 연장`) : order(me, "RENEWAL", { serverId: sv.id }, payOf(a), `'${sv.name}' 30일 연장`);
    }
    case "set_auto_renew": {
      const sv = await findServer(me, a.server);
      if (!sv.poolId) throw new Error(sv.plan.isFree ? "무료 서버는 자동 연장이 없어요. 7일마다 연장해 주세요." : "이 서버는 자동 연장을 쓸 수 없어요.");
      await setAutoRenew(me.id, sv.poolId, !!a.on);
      await done("server.auto_renew", { on: !!a.on }, sv.id);
      return a.on ? `'${sv.name}' 는 끝나기 하루 전에 포인트로 자동 연장돼요. 포인트를 넉넉히 넣어 두세요.` : `'${sv.name}' 자동 연장을 껐어요.`;
    }
    case "server_option": {
      const sv = await findServer(me, a.server);
      if (a.option === "rename") {
        const nm = String(a.name ?? "").trim().slice(0, 60);
        if (!nm) throw new Error("새 이름을 알려 주세요.");
        await db.update(t.servers).set({ name: nm }).where(eq(t.servers.id, sv.id));
        await done("server.renamed", { name: nm }, sv.id);
        return `이름을 '${nm}' 로 바꿨어요.`;
      }
      const on = !!a.on;
      await db.update(t.servers).set(a.option === "auto_restart" ? { autoRestartCrash: on } : { autoBackup: on }).where(eq(t.servers.id, sv.id));
      await done(a.option === "auto_restart" ? "settings.auto_restart" : "settings.auto_backup", { on }, sv.id);
      return `'${sv.name}' ${a.option === "auto_restart" ? "자동 복구" : "자동 백업"}를 ${on ? "켰어요" : "껐어요"}.`;
    }
    case "buy_domain": {
      const domain = String(a.domain ?? "").trim().toLowerCase();
      const years = Math.max(1, Math.min(10, Number(a.years) || 1));
      return order(me, "DOMAIN", { domain, years, workspaceId: (await ws()) ?? undefined }, payOf(a), `도메인 ${domain}`);
    }
    case "add_domain": {
      const z = await addZone(me, String(a.domain ?? ""), await ws());
      return `${z.name} 을 넣었어요. 도메인을 산 곳에서 네임서버를 이렇게 바꿔 주세요: ${(z.nameServers ?? []).join(", ")}. 바꾸면 몇 분~몇 시간 뒤 연결돼요. [도메인 열기](/domains/${z.id})`;
    }
    case "create_free_website": {
      const s = await createFreeSite(me.id, { name: String(a.name ?? "") });
      return `웹호스팅 사이트를 만들었어요: ${(s as { hostname?: string }).hostname ?? ""} 파일은 여기서 올려요: [웹호스팅 열기](${domainUrl("/domains/web")})`;
    }
    case "notification_settings": {
      const on = !!a.on, kind = String(a.kind);
      if (kind === "discord_dm") {
        if (on && !me.discordId) return `먼저 디스코드를 연동해야 해요: [디스코드 연동하기](${LINKS.discord![0]})`;
        await db.update(t.users).set({ discordNotify: on }).where(eq(t.users.id, me.id));
      } else await db.update(t.users).set({ mailPrefs: { ...(me.mailPrefs ?? {}), [kind]: on } }).where(eq(t.users.id, me.id));
      return `${kind === "discord_dm" ? "디스코드 DM 알림" : MAIL[kind as keyof typeof MAIL]}을 ${on ? "켰어요" : "껐어요"}.`;
    }
    case "remote_channel": {
      const ch = String(a.channel) as "sms", on = !!a.on;
      await db.update(t.users).set({ remote: { ...(me.remote ?? {}), [ch]: on } }).where(eq(t.users.id, me.id));
      await done("account.remote_channel", { channel: ch, on });
      const how = { sms: "[문자 관리 설정](/phone)", telegram: "[텔레그램 연결](/phone)", discord: "디스코드 연동", mcp: "[API 토큰 만들기](/account?tab=dev)" }[ch];
      return on ? `켰어요. 아직 연결하지 않았다면 ${how} 에서 마무리해 주세요.` : "껐어요. 그쪽에서는 서버를 바꿀 수 없어요.";
    }
    case "cancel_order": {
      const o = await cancelOrder(String(a.order ?? ""), me.id);
      return `주문을 취소했어요 (${won(o.amountKrw)}).`;
    }
    case "list_backups": {
      const sv = await findServer(me, a.server, false);
      await requireServer(sv.id, "backups", me);
      const l = await ops.backups.list(sv).catch(() => []);
      return l.length ? l.slice(0, 10).map((b) => `- ${b.name} · ${new Date(b.createdAt).toLocaleString("ko-KR")} · ${(b.bytes / 1048576).toFixed(0)}MB${b.successful ? "" : " (실패)"} (id ${b.id})`).join("\n") : "백업이 없어요. 백업을 만들어 달라고 말해 주세요.";
    }
    case "backup_download": {
      const sv = await findServer(me, a.server, false);
      await requireServer(sv.id, "backups", me);
      const url = await ops.backups.downloadUrl(sv, String(a.backup ?? ""));
      return `받기 링크예요. 잠깐만 쓸 수 있고 남에게 보내면 안 돼요: [백업 받기](${url})`;
    }
    case "restore_backup": {
      const sv = await findServer(me, a.server, false);
      await requireServer(sv.id, "backups", me);
      await ops.backups.restore(sv, String(a.backup ?? ""));
      await done("backup.restore", {}, sv.id);
      return `'${sv.name}' 를 백업으로 되돌리고 있어요. 몇 분 걸려요.`;
    }
    case "reinstall_server": {
      const sv = await findServer(me, a.server, false);
      await requireServer(sv.id, "danger", me);
      await ops.reinstall(sv);
      await done("server.reinstall", {}, sv.id);
      return `'${sv.name}' 를 다시 설치하고 있어요.`;
    }
    case "delete_server": {
      const sv = await findServer(me, a.server);
      await deleteServer(sv.id, me.id);
      return `'${sv.name}' 를 지웠어요.`;
    }
    case "create_workspace": {
      const w = await createWorkspace(me.id, String(a.name ?? ""));
      return `워크스페이스 '${w.name}' 를 만들었어요. [열기](/workspaces/${w.id})`;
    }
    case "invite_member": {
      if (!actor.space) throw new Error("개인용 워크스페이스에는 초대할 수 없어요. 팀 워크스페이스를 먼저 만들거나 골라 주세요.");
      await inviteMember(actor.space, me, String(a.email ?? "").trim(), (String(a.role ?? "MEMBER") as "MEMBER"));
      return `${a.email} 에게 초대 메일을 보냈어요.`;
    }
    case "open_ticket": {
      const sv = a.server ? await findServer(me, a.server, false).catch(() => null) : null;
      const [tk] = await db.insert(t.supportTickets).values({ userId: me.id, subject: String(a.subject ?? "문의").slice(0, 100), serverId: sv?.id ?? null }).returning();
      await db.insert(t.supportMessages).values({ ticketId: tk!.id, authorId: me.id, body: String(a.body ?? "").slice(0, 3000), isStaff: false });
      void import("@aude/core/discord").then((m) => m.notify("admin", "새 문의 (AI 채팅)", `${tk!.subject}`)).catch(() => undefined);
      return `상담원에게 문의를 남겼어요. 답이 오면 알려 드릴게요. [문의 보기](/support/${tk!.id})`;
    }
  }
  throw new Error(`없는 도구예요: ${name}`);
}

