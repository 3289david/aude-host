// 대시보드 AI 채팅 전용 도구: 요금제 보기, 서버 만들기 · 주문, 연장, 도메인 찾기 · 사기, 포인트 충전.
// API 토큰(MCP)으로는 쓸 수 없다. 돈이 드는 일은 사용자가 금액을 보고 "예"를 눌러야 한다.
// 포인트가 모자라거나 카드로 내고 싶으면 주문만 만들고 결제 화면 링크를 준다 (결제는 사용자가 그 화면에서).
import { db, t, eq, and, asc, desc } from "@aude/db";
import { createOrder, quote, type OrderType } from "@aude/core/billing";
import type { OrderPayload } from "@aude/db/schema";
import { extendServer, FREE_PERIOD_DAYS } from "@aude/core/provisioning";
import { searchDomains, quoteDomains } from "@aude/core/registrar";
import { workspaceTarget } from "@aude/core/workspaces";
import { serversOf } from "@aude/core/phoneIvr";
import { createFreeServer, freeUsage, SMALL_FREE } from "@aude/core/freeServer";
import type { Actor } from "@/lib/mcp";

type User = typeof t.users.$inferSelect;
const won = (n: number) => `${n.toLocaleString()}원`;
const ram = (mb: number) => (mb < 1024 ? `${mb}MB` : `${+(mb / 1024).toFixed(1)}GB`);
const KIND: Record<string, string> = { MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", GAME: "게임 서버", APP: "앱 · 웹사이트", DATABASE: "데이터베이스", LAVALINK: "라바링크", VOICE: "음성 서버", GENERAL: "VPS" };
const pay = { type: "string", enum: ["points", "card"], description: "points: 포인트로 바로 결제, card: 결제 화면 링크를 만들어 줘요. 사용자가 말하지 않으면 포인트가 충분할 때 points" };

export const SHOP_TOOLS = [
  { name: "account_summary", description: "포인트 잔액, 이메일 · 휴대폰 인증 여부, 무료 서버를 몇 개 쓰는지, 결제 기다리는 주문을 보여 줘요.", inputSchema: { type: "object", properties: {} } },
  { name: "list_plans", description: "서버 요금제(무료 포함)와 만들 수 있는 서버 종류(템플릿)를 보여 줘요. 서버를 만들기 전에 꼭 불러서 planId · eggId 를 확인해.", inputSchema: { type: "object", properties: { category: { type: "string", enum: Object.keys(KIND) } } } },
  { name: "create_free_server", description: "무료 서버를 만들어요. planId 는 list_plans 의 무료 요금제.", inputSchema: { type: "object", properties: { planId: { type: "string" }, name: { type: "string", maxLength: 60 }, eggId: { type: "string" } }, required: ["planId", "name"] } },
  { name: "order_server", description: "유료 서버를 사서 바로 만들어요 (30일).", inputSchema: { type: "object", properties: { planId: { type: "string" }, name: { type: "string", maxLength: 60 }, eggId: { type: "string" }, pay }, required: ["planId", "name"] } },
  { name: "renew_server", description: "서버 기간을 늘려요. 무료 서버는 무료로 7일(끝나기 2일 전부터), 유료 서버는 30일 결제.", inputSchema: { type: "object", properties: { server: { type: "string", description: "서버 ID 또는 이름" }, pay }, required: ["server"] } },
  { name: "search_domain", description: "도메인 이름을 살 수 있는지와 1년 가격을 찾아요. 예: mysite 또는 mysite.kr", inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
  { name: "buy_domain", description: "도메인을 사요. search_domain 으로 살 수 있는지 먼저 확인해.", inputSchema: { type: "object", properties: { domain: { type: "string" }, years: { type: "integer", minimum: 1, maximum: 10 }, pay }, required: ["domain"] } },
  { name: "charge_points", description: "포인트 충전 결제 화면 링크를 만들어요 (1,000 이상). 결제는 사용자가 그 화면에서 해요.", inputSchema: { type: "object", properties: { points: { type: "integer", minimum: 1000, maximum: 1000000 } }, required: ["points"] } },
] as const;

/** 돈이 들거나 서버를 만드는 일: 사용자 확인을 받는다 */
export const SHOP_CONFIRM = new Set(["create_free_server", "order_server", "renew_server", "buy_domain"]);
export const isShopTool = (name: string) => SHOP_TOOLS.some((x) => x.name === name);

async function findServer(user: User, q: unknown) {
  const key = String(q ?? "").trim(), low = key.toLowerCase();
  if (!key) throw new Error("server 를 알려 주세요.");
  const list = await serversOf(user.id);
  const hit = list.find((s) => s.id === key) ?? list.find((s) => s.name.toLowerCase() === low) ?? (() => { const f = list.filter((s) => s.name.toLowerCase().includes(low)); return f.length === 1 ? f[0] : undefined; })();
  const sv = hit ? await db.query.servers.findFirst({ where: eq(t.servers.id, hit.id), with: { plan: true } }) : null;
  if (!sv || sv.ownerId !== user.id) throw new Error(`'${key}' 서버를 찾지 못했어요. 연장은 서버 주인만 할 수 있어요.`);
  return sv;
}

const plan = (id: unknown) => db.query.plans.findFirst({ where: eq(t.plans.id, String(id ?? "")) });
const payOf = (a: Record<string, unknown>) => (a.pay === "card" ? "card" : "points");

/** 무엇을 얼마에 사는지 (확인 카드에 보일 한 줄) */
export async function shopSummary(user: User, tool: string, a: Record<string, unknown>): Promise<string> {
  const by = payOf(a) === "card" ? "카드로 결제" : "포인트로 결제";
  if (tool === "create_free_server") { const p = await plan(a.planId); return `무료 ${KIND[p?.category ?? ""] ?? ""} 서버 '${a.name}' 만들기${p ? ` · RAM ${ram(p.memoryMb)}` : ""}`; }
  if (tool === "order_server") { const p = await plan(a.planId); return p ? `${KIND[p.category] ?? ""} 서버 '${a.name}' · RAM ${ram(p.memoryMb)} · 30일 ${won(p.priceKrw)} · ${by}` : `서버 '${a.name}' 사기`; }
  if (tool === "renew_server") {
    const sv = await findServer(user, a.server).catch(() => null);
    if (!sv) return `'${a.server}' 서버 연장`;
    return sv.plan.isFree ? `무료 서버 '${sv.name}' ${FREE_PERIOD_DAYS}일 연장` : `'${sv.name}' 30일 연장 · ${won(sv.plan.priceKrw)} · ${by}`;
  }
  if (tool === "buy_domain") {
    const years = Math.max(1, Math.min(10, Number(a.years) || 1));
    const q = await quoteDomains([String(a.domain ?? "")]).catch(() => null);
    const total = q?.plans.find((p) => p.years === years)?.total;
    return `도메인 ${a.domain} ${years}년${total ? ` · ${won(total)}` : ""} · ${by}`;
  }
  return tool;
}

/** 주문을 만들고, 포인트로 냈으면 끝, 카드면 결제 화면 링크 */
async function order(user: User, type: OrderType, payload: OrderPayload, how: "points" | "card", label: string) {
  if (!user.emailVerifiedAt && process.env.DEMO_MODE !== "true") throw new Error("이메일 인증을 먼저 해 주세요. 링크: /verify");
  const price = await quote(user.id, type, { ...payload });
  if (how === "points" && user.points < price) {
    throw new Error(`포인트가 모자라요 (필요 ${won(price)}, 지금 ${user.points.toLocaleString()}P). 카드로 결제하거나 포인트를 충전해 달라고 말해 주세요.`);
  }
  if (how === "card" && process.env.PAYMENT_REQUIRES_PHONE === "true" && !user.phoneVerifiedAt) throw new Error("결제 전 휴대폰 본인인증이 필요해요. 링크: /verify");
  const o = await createOrder({ userId: user.id, type, method: how === "points" ? "POINTS" : "CARD", payload });
  if (o.status === "PENDING") return `${label} 주문을 만들었어요 (${won(o.amountKrw)}). 결제 화면에서 결제하면 바로 처리돼요: [결제하러 가기](/orders/${o.id})`;
  const done = await db.query.orders.findFirst({ where: eq(t.orders.id, o.id) });
  const sid = done?.payload.serverId;
  return `${label} 결제를 마쳤어요 (${won(o.amountKrw)}, 포인트).${sid ? ` [서버 열기](/servers/${sid})` : ""}`;
}

export async function callShopTool(user: User, actor: Actor, name: string, a: Record<string, unknown>): Promise<string> {
  if (actor.via !== "assistant") throw new Error("이 도구는 대시보드 AI 채팅에서만 쓸 수 있어요.");
  // 늘 최신 포인트 · 인증 상태로
  const me = (await db.query.users.findFirst({ where: eq(t.users.id, user.id) })) ?? user;
  const ws = () => workspaceTarget(actor.space ?? null, me);

  if (name === "account_summary") {
    const f = await freeUsage(me.id);
    const pending = await db.select({ id: t.orders.id, type: t.orders.type, amountKrw: t.orders.amountKrw }).from(t.orders).where(and(eq(t.orders.userId, me.id), eq(t.orders.status, "PENDING"))).orderBy(desc(t.orders.createdAt)).limit(5);
    return [
      `포인트: ${me.points.toLocaleString()}P (1P = 1원)`,
      `이메일 인증: ${me.emailVerifiedAt ? "완료" : "안 함 (/verify)"} · 휴대폰 인증: ${me.phoneVerifiedAt ? "완료" : "안 함 (/verify)"}`,
      `무료 서버: 마크 ${f.mc}개 · 작은 서버 ${f.small}개 사용 중 (마크 1개 또는 작은 서버 ${SMALL_FREE}개 중 하나)`,
      pending.length ? `결제 기다리는 주문: ${pending.map((o) => `${o.type} ${won(o.amountKrw)} → /orders/${o.id}`).join(", ")}` : "결제 기다리는 주문: 없음",
    ].join("\n");
  }
  if (name === "list_plans") {
    const cat = a.category ? String(a.category) : null;
    const rows = await db.select().from(t.plans).where(cat ? and(eq(t.plans.active, true), eq(t.plans.category, cat as "MINECRAFT")) : eq(t.plans.active, true)).orderBy(asc(t.plans.category), asc(t.plans.sortOrder), asc(t.plans.priceKrw));
    const eggs = await db.select({ id: t.eggs.id, name: t.eggs.name, category: t.eggs.category }).from(t.eggs).where(cat ? and(eq(t.eggs.enabled, true), eq(t.eggs.category, cat as "MINECRAFT")) : eq(t.eggs.enabled, true));
    const cats = [...new Set(rows.map((p) => p.category))];
    return cats.map((c) => [
      `## ${KIND[c] ?? c}`,
      ...rows.filter((p) => p.category === c).slice(0, 12).map((p) => `- ${p.isFree ? "무료" : won(p.priceKrw) + "/30일"} · RAM ${ram(p.memoryMb)} · CPU ${p.cpuPercent / 100}코어 · 저장 ${ram(p.diskMb)} (planId: ${p.id})`),
      `종류: ${eggs.filter((e) => e.category === c).slice(0, 10).map((e) => `${e.name} (eggId: ${e.id})`).join(", ") || "기본"}`,
    ].join("\n")).join("\n\n") || "쓸 수 있는 요금제가 없어요.";
  }
  if (name === "create_free_server") {
    const s = await createFreeServer(me, { planId: String(a.planId ?? ""), name: String(a.name ?? "").trim().slice(0, 60) || "내 서버", eggId: a.eggId ? String(a.eggId) : undefined }, await ws());
    return `무료 서버 '${s.name}' 를 만들었어요. 설치가 끝나면 켤 수 있어요. [서버 열기](/servers/${s.id})`;
  }
  if (name === "order_server") {
    const p = await plan(a.planId);
    if (!p || !p.active) throw new Error("요금제를 찾지 못했어요. list_plans 로 확인해 주세요.");
    if (p.isFree) throw new Error("무료 요금제는 create_free_server 로 만들어요.");
    return order(me, "NEW_SERVER", { planId: p.id, serverName: String(a.name ?? "").trim().slice(0, 60) || "내 서버", eggId: a.eggId ? String(a.eggId) : undefined, workspaceId: (await ws()) ?? undefined }, payOf(a), `서버 '${a.name}'`);
  }
  if (name === "renew_server") {
    const sv = await findServer(me, a.server);
    if (sv.plan.isFree) {
      if (sv.expiresAt.getTime() - Date.now() > 2 * 86400_000) throw new Error(`무료 서버는 끝나기 2일 전부터 연장할 수 있어요. 지금은 ${sv.expiresAt.toLocaleDateString("ko-KR")} 까지예요.`);
      if (sv.status === "DELETED") throw new Error("삭제된 서버예요.");
      await extendServer(sv.id, FREE_PERIOD_DAYS, me.id, "free-renew");
      return `'${sv.name}' 를 ${FREE_PERIOD_DAYS}일 늘렸어요.`;
    }
    return order(me, "RENEWAL", { serverId: sv.id }, payOf(a), `'${sv.name}' 30일 연장`);
  }
  if (name === "search_domain") {
    const r = await searchDomains(String(a.name ?? ""));
    const st = { available: "살 수 있어요", taken: "이미 누가 써요", unknown: "확인 못 함", added: "이미 등록됨" } as const;
    return r.length ? r.map((d) => `- ${d.domain}: ${st[d.status]}${d.status === "available" && d.priceKrw ? ` · 1년 ${won(d.priceKrw)}${d.renewKrw ? ` (연장 ${won(d.renewKrw)})` : ""}` : ""}`).join("\n") : "찾은 도메인이 없어요.";
  }
  if (name === "buy_domain") {
    const domain = String(a.domain ?? "").trim().toLowerCase();
    const years = Math.max(1, Math.min(10, Number(a.years) || 1));
    return order(me, "DOMAIN", { domain, years, workspaceId: (await ws()) ?? undefined }, payOf(a), `도메인 ${domain}`);
  }
  if (name === "charge_points") {
    const points = Math.floor(Number(a.points) || 0);
    return order(me, "POINT_CHARGE", { points }, "card", `${points.toLocaleString()}P 충전`);
  }
  throw new Error(`없는 도구예요: ${name}`);
}
