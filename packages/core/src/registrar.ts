// 도메인 사기: 등록 가능 여부(RDAP) · 가격 · 결제 뒤 등록 처리.
// 등록 업체는 OpenProvider. 설정돼 있으면 확인 · 등록을 API 로 바로 하고, 아니면(또는 실패하면) 관리자 대기열에 넣어 손으로 등록한다.
// 네임서버는 처음부터 Cloudflare 것으로 등록해서, 등록이 끝나면 DNS · 보안 · 메일을 바로 쓸 수 있다.
import { db, t, eq } from "@aude/db";
import { cf } from "./cloudflare";
import { env } from "./env";
import { notify } from "./discord";
import { MAX_DOMAINS, planOf, priceFrom, type Cost, type Margin, type Plan, type Price } from "./domainPrice";
import { HOST_RE } from "./hostnames";
import { openproviderReady, opCheck, opRegister, opRenewCost, type Money, type OpCheck } from "./openprovider";

/**
 * 파는 도메인 끝과 원가 [첫해, 연장] (달러). 등록 업체에서 실제 원가를 받지 못했을 때만 쓴다.
 * 2026-12-16 등록 업체의 공개 가격(회원 할인 전). me · gg 는 공개 가격이 없어서 다른 업체의 1.5배로 넉넉히 잡았다.
 */
const REF: Record<string, [number, number]> = {
  com: [12.17, 12.17], net: [15.53, 19.99], org: [19.99, 20.9], kr: [60, 72], "co.kr": [60, 72], "or.kr": [60, 72], io: [74.98, 89.98], dev: [23.98, 23.98], app: [26.98, 26.98],
  xyz: [22.1, 22.1], me: [26, 26], gg: [78, 78], "한국": [60, 72], shop: [31.98, 55.98], site: [34.98, 34.98], store: [53, 53], online: [29.98, 29.98], cloud: [25.98, 35.98],
};
/** 운영자가 직접 정한 값: DOMAIN_PRICES="com=19000,net=25000" (첫해와 연장에 같이 쓴다) */
const fixedPrices = (): Record<string, number> => Object.fromEntries((process.env.DOMAIN_PRICES ?? "").split(",").map((x) => x.split("=").map((y) => y.trim())).filter((x) => x.length === 2 && Number(x[1]) > 0).map(([k, v]) => [k, Number(v)]));

export function tldOf(domain: string) {
  const parts = domain.split("."), two = parts.slice(-2).join(".");
  return REF[two] !== undefined && parts.length > 2 ? two : parts[parts.length - 1]!;
}
/** 파는 도메인인지 보고 끝(TLD)을 돌려준다 */
function sellable(domain: string): string {
  const tld = tldOf(domain);
  // "이름.끝" 만 판다 (mail.naver.com 같은 하위 주소는 살 수 없다)
  if (domain.slice(0, -(tld.length + 1)).includes(".")) throw new Error("www 같은 앞부분을 빼고 '이름.com' 처럼 적어 주세요.");
  if (!REF[tld]) throw new Error("이 도메인 끝(TLD)은 아직 팔지 않아요.");
  return tld;
}

const num = (k: string, d: number) => { const n = Number(process.env[k]); return Number.isFinite(n) && n > 0 ? n : d; };
/** 환율은 실제보다 조금 높게 잡아서 환율이 올라도 손해 보지 않게 한다 */
export const margin = (): Margin => ({ pct: num("DOMAIN_MARGIN_PCT", 25), min: num("DOMAIN_MARGIN_MIN_PCT", 10), won: num("DOMAIN_MARGIN_WON", 3000), eur: num("DOMAIN_EUR_KRW", 1500), usd: num("DOMAIN_USD_KRW", 1400) });
const toKrw = (x: Money | null | undefined, m: Margin): number | null => { const r = x && x.price > 0 ? { EUR: m.eur, USD: m.usd, KRW: 1 }[x.currency.toUpperCase()] : undefined; return r ? x!.price * r : null; };

/** 연장 원가. 같은 끝은 값이 같아서 6시간 동안 기억한다 (프리미엄은 이름마다 다르다) */
const kept = new Map<string, { at: number; cost: Money | null }>();
async function renewCost(domain: string, premium: boolean): Promise<Money | null> {
  if (!openproviderReady()) return null;
  const key = premium ? domain : tldOf(domain), hit = kept.get(key);
  if (hit && Date.now() - hit.at < (hit.cost ? 6 * 3600_000 : 600_000)) return hit.cost;
  const cost = await opRenewCost(domain).catch((e) => { console.error("[domain price]", key, e instanceof Error ? e.message : e); return null; });
  kept.set(key, { at: Date.now(), cost }); return cost;
}
/** 파는 값. 원가를 받지 못하면 비싼 쪽으로 잡는다 */
async function priceOf(domain: string, hit?: OpCheck): Promise<{ price: Price; live: boolean }> {
  const m = margin(), tld = sellable(domain), ref = REF[tld]!, first = toKrw(hit?.cost, m), next = first === null ? null : toKrw(await renewCost(domain, !!hit?.premium), m);
  const cost: Cost = { first: first ?? ref[0] * m.usd, next: next ?? Math.max(ref[1] * m.usd, first ?? 0) };
  return { price: priceFrom(cost, m, fixedPrices()[tld]), live: first !== null && next !== null };
}
/** 이미 산 도메인의 1년 연장 값 */
export async function renewalPrice(domain: string): Promise<number> {
  const m = margin(), tld = sellable(domain), next = toKrw(await renewCost(domain, true), m) ?? REF[tld]![1] * m.usd;
  return priceFrom({ first: next, next }, m, fixedPrices()[tld]).next;
}
/** 끝(TLD)마다의 가격표. 원가가 들어 있으니 손님 화면에는 first · next 만 보낸다 */
let listed: { at: number; rows: { tld: string; price: Price; live: boolean }[] } | null = null;
export async function priceTable() {
  if (listed && Date.now() - listed.at < 3600_000) return listed.rows;
  const tlds = Object.keys(REF), probe = (x: string) => `audest-price-check.${x}`;
  const op = openproviderReady() ? await opCheck(tlds.filter((x) => /^[a-z.]+$/.test(x)).map(probe)).catch(() => null) : null;
  const rows = await Promise.all(tlds.map(async (tld) => ({ tld, ...(await priceOf(probe(tld), op?.find((x) => x.domain === probe(tld)))) })));
  listed = { at: Date.now(), rows }; return rows;
}

/** 도메인 끝(TLD)마다 공식 등록 기관의 RDAP 주소 (IANA 목록, 하루에 한 번 새로) */
let boot: { at: number; map: Map<string, string> } | null = null;
async function registryOf(tld: string): Promise<string | null> {
  if (!boot || Date.now() - boot.at > 86400_000) {
    const j = await fetch("https://data.iana.org/rdap/dns.json", { signal: AbortSignal.timeout(6000) }).then((r) => r.json() as Promise<{ services: [string[], string[]][] }>).catch(() => null);
    if (j) boot = { at: Date.now(), map: new Map(j.services.flatMap(([tlds, urls]) => tlds.map((x) => [x, urls[0]!] as const))) };
  }
  return boot?.map.get(tld) ?? null;
}

/** 등록 기관이 "없다(404)" 고 할 때만 살 수 있는 것으로 본다. 모르는 끝이나 오류는 unknown */
async function rdap(domain: string): Promise<"available" | "taken" | "unknown"> {
  const base = await registryOf(domain.split(".").pop()!);
  if (!base) return "unknown";
  const r = await fetch(`${base.replace(/\/?$/, "/")}domain/${domain}`, { headers: { accept: "application/rdap+json" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  return r?.status === 404 ? "available" : r?.ok ? "taken" : "unknown";
}

export type DomainCheck = { domain: string; status: "available" | "taken" | "unknown" | "added"; priceKrw: number | null; /** 1년 연장 값 */ renewKrw: number | null };

/** 화면이 나눠서 부르는 묶음. 하나가 느려도 나머지는 먼저 보인다 */
export const SEARCH_SETS = { main: ["com", "kr", "co.kr", "net"], tech: ["io", "dev", "app", "cloud", "gg", "me"], shop: ["shop", "store", "site", "online", "xyz", "org"], ideas: [] as string[] };
export type SearchSet = keyof typeof SEARCH_SETS;
const ideas = (l: string) => [`get${l}.com`, `${l}lab.com`, `my${l}.kr`, `${l}studio.com`, `${l}korea.com`, `the${l}.kr`, `${l}-official.com`, `${l}app.com`];
/** "mybrand" 이나 "mybrand.com" 을 넣으면 여러 끝(TLD)으로 확인 */
export async function searchDomains(raw: string, set: SearchSet = "main"): Promise<DomainCheck[]> {
  const q = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  const label = q.split(".")[0]!.replace(/[^a-z0-9-]/g, "");
  if (label.length < 2 || label.length > 63) throw new Error("이름을 2~63자 영문 · 숫자 · - 로 적어 주세요.");
  const want = set === "main" && q.includes(".") ? [q] : [], names = [...new Set([...want, ...(set === "ideas" ? ideas(label) : SEARCH_SETS[set].map((x) => `${label}.${x}`))])].filter((d) => HOST_RE.test(d)).slice(0, 9);
  // OpenProvider 가 있으면 한 번에 정확하게, 없으면 RDAP 로
  const op = openproviderReady() ? await opCheck(names).catch(() => null) : null;
  return Promise.all(names.map(async (domain) => {
    const hit = op?.find((x) => x.domain === domain), p = await priceOf(domain, hit).catch(() => null), priceKrw = p?.price.first ?? null, renewKrw = p?.price.next ?? null;
    if (await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, domain) })) return { domain, status: "added" as const, priceKrw, renewKrw };
    if (!p) return { domain, status: "unknown" as const, priceKrw, renewKrw };
    return { domain, status: hit && hit.status !== "unknown" ? hit.status : await rdap(domain), priceKrw, renewKrw };
  }));
}

export const cleanNames = (l: (string | undefined)[]) => [...new Set(l.map((x) => (x ?? "").trim().toLowerCase()).filter(Boolean))];
/** 담은 도메인의 기간별 가격. 살 수 있는지는 주문할 때 다시 본다 */
export async function quoteDomains(raw: string[]): Promise<{ items: { domain: string; price: number; renew: number }[]; plans: Plan[] }> {
  const names = cleanNames(raw); if (!names.length) throw new Error("도메인을 골라 주세요."); if (names.length > MAX_DOMAINS) throw new Error(`한 번에 ${MAX_DOMAINS}개까지 살 수 있어요.`);
  const op = openproviderReady() ? await opCheck(names).catch(() => null) : null, prices = await Promise.all(names.map(async (d) => (await priceOf(d, op?.find((x) => x.domain === d))).price)), m = margin();
  return { items: names.map((domain, i) => ({ domain, price: prices[i]!.first, renew: prices[i]!.next })), plans: [1, 2, 3, 5].map((y) => planOf(prices, y, m)) };
}
/** 주문할 값. 하나라도 살 수 없으면 무엇 때문인지 알려 준다 */
export async function orderDomains(raw: string[], years: number): Promise<Plan> {
  const names = cleanNames(raw), q = await quoteDomains(names), plan = q.plans.find((p) => p.years === years); if (!plan) throw new Error("기간을 골라 주세요.");
  const bad = (await Promise.all(names.map(async (d) => ({ d, r: (await searchDomains(d)).find((x) => x.domain === d) })))).find((x) => x.r?.status !== "available");
  if (bad) throw new Error(bad.r?.status === "taken" ? `${bad.d} 은(는) 이미 누가 쓰고 있어요.` : bad.r?.status === "added" ? `${bad.d} 은(는) 이미 Audest에 있어요.` : `지금은 ${bad.d} 을(를) 확인할 수 없어요. 잠시 뒤에 다시 해 주세요.`);
  return plan;
}

/** 결제가 끝난 도메인 주문 처리: Cloudflare 존을 만들어 두고 관리자에게 등록을 맡긴다 */
export async function fulfillDomain(order: { id: string; userId: string; payload: { domain?: string; domains?: string[]; years?: number; workspaceId?: string } }) {
  for (const domain of cleanNames(order.payload.domains?.length ? order.payload.domains : [order.payload.domain])) await registerOne({ ...order, payload: { ...order.payload, domain } });
}
async function registerOne(order: { id: string; userId: string; payload: { domain?: string; years?: number; workspaceId?: string } }) {
  const domain = order.payload.domain!;
  let z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, domain) });
  if (z?.extras.orderId === order.id) return z; // 앞에서 끝낸 것
  if (z) {
    // 같은 도메인을 두 번 결제했거나 그 사이 다른 사람이 샀다: 다시 등록하지 않고 관리자가 환불한다
    await notify("payment", "도메인 중복 결제: 환불 필요", `${domain} 은 이미 Audest 에 있어요. 등록하지 않았으니 이 주문을 환불해 주세요.`, [{ name: "주문", value: order.id }]).catch(() => undefined);
    return z;
  }
  {
    const cz = await cf<{ id: string; name_servers: string[] }>("POST", "/zones", { name: domain, account: { id: env("CF_ACCOUNT_ID") }, type: "full" }).catch(() => null);
    [z] = await db.insert(t.dnsZones).values({
      ownerId: order.userId, workspaceId: order.payload.workspaceId ?? null, name: domain, cfZoneId: cz?.id ?? null,
      nameServers: cz?.name_servers ?? [], status: "REGISTERING", purchased: true, extras: { orderId: order.id },
    }).returning();
  }
  // OpenProvider 로 바로 등록 (네임서버는 Cloudflare 것으로)
  if (openproviderReady() && z!.nameServers.length) {
    try {
      const r = await opRegister(domain, order.payload.years ?? 1, z!.nameServers);
      const exp = r.expiration_date ? new Date(r.expiration_date) : new Date(Date.now() + (order.payload.years ?? 1) * 365 * 86400_000);
      await db.update(t.dnsZones).set({ status: "PENDING", expiresAt: exp, extras: { ...z!.extras, registrarId: r.id, transferLock: true } }).where(eq(t.dnsZones.id, z!.id));
      await notify("payment", "도메인 등록 완료 (OpenProvider)", `${domain} · ${order.payload.years ?? 1}년`, [{ name: "주문", value: order.id }]).catch(() => undefined);
      return z!;
    } catch (e) {
      await notify("payment", "도메인 자동 등록 실패", `${domain}: ${e instanceof Error ? e.message : String(e)}\n관리자 › 도메인 대기열에서 손으로 등록해 주세요.`, [{ name: "주문", value: order.id }]).catch(() => undefined);
      return z!;
    }
  }
  await notify("payment", "도메인 등록 필요", `${domain} · ${order.payload.years ?? 1}년\n네임서버: ${z!.nameServers.join(", ") || "(Cloudflare 존 생성 실패, 관리자 화면에서 다시)"}\n등록 뒤 관리자 › 도메인에서 '등록 완료'를 눌러 주세요.`, [{ name: "주문", value: order.id }]).catch(() => undefined);
  return z!;
}

/** 관리자: 등록 업체에서 등록을 마쳤을 때 */
export async function markRegistered(zoneId: string, years: number) {
  const z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, zoneId) });
  if (!z) throw new Error("도메인을 찾을 수 없어요.");
  let cfZoneId = z.cfZoneId, ns = z.nameServers;
  if (!cfZoneId) {
    const cz = await cf<{ id: string; name_servers: string[] }>("POST", "/zones", { name: z.name, account: { id: env("CF_ACCOUNT_ID") }, type: "full" });
    cfZoneId = cz.id; ns = cz.name_servers;
  }
  await db.update(t.dnsZones).set({ status: "PENDING", cfZoneId, nameServers: ns, expiresAt: new Date(Date.now() + years * 365 * 86400_000) }).where(eq(t.dnsZones.id, zoneId));
}

export async function registeringQueue() {
  return db.select().from(t.dnsZones).where(eq(t.dnsZones.status, "REGISTERING"));
}
