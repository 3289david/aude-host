// 도메인 사기: 등록 가능 여부(RDAP) · 가격 · 결제 뒤 등록 처리.
// 등록 업체는 OpenProvider. 설정돼 있으면 확인 · 등록을 API 로 바로 하고, 아니면(또는 실패하면) 관리자 대기열에 넣어 손으로 등록한다.
// 네임서버는 처음부터 Cloudflare 것으로 등록해서, 등록이 끝나면 DNS · 보안 · 메일을 바로 쓸 수 있다.
import { db, t, eq } from "@aude/db";
import { cf } from "./cloudflare";
import { env } from "./env";
import { notify } from "./discord";
import { listPrice, MAX_DOMAINS, planOf, type Margin, type Plan } from "./domainPrice";
import { HOST_RE } from "./hostnames";
import { openproviderReady, opCheck, opRegister } from "./openprovider";

/** 1년 가격 (원). DOMAIN_PRICES="com=19000,kr=23000" 으로 바꿀 수 있다 */
const BASE: Record<string, number> = {
  com: 19000, net: 21000, org: 21000, kr: 23000, "co.kr": 23000, "or.kr": 23000, io: 75000, dev: 22000, app: 26000,
  xyz: 6000, me: 30000, gg: 95000, "한국": 23000, shop: 9000, site: 6000, store: 9000, online: 9000, cloud: 12000,
};
export function domainPrices(): Record<string, number> {
  const over = Object.fromEntries((process.env.DOMAIN_PRICES ?? "").split(",").map((x) => x.split("=").map((y) => y.trim())).filter((x) => x.length === 2 && Number(x[1]) > 0).map(([k, v]) => [k, Number(v)]));
  return { ...BASE, ...over };
}

export function tldOf(domain: string) {
  const parts = domain.split(".");
  const two = parts.slice(-2).join(".");
  return domainPrices()[two] !== undefined && parts.length > 2 ? two : parts[parts.length - 1]!;
}

/** 마진. 원가는 등록 업체에서 바로 받아 오고, 못 받으면 가격표를 쓴다 */
const num = (k: string, d: number) => { const n = Number(process.env[k]); return Number.isFinite(n) && n > 0 ? n : d; };
export const margin = (): Margin => ({ pct: num("DOMAIN_MARGIN_PCT", 25), min: num("DOMAIN_MARGIN_MIN_PCT", 10), eur: num("DOMAIN_EUR_KRW", 1750) });
export function priceOf(domain: string, years = 1) {
  const tld = tldOf(domain), p = domainPrices()[tld];
  // "이름.끝" 만 판다 (mail.naver.com 같은 하위 주소는 살 수 없다)
  if (domain.slice(0, -(tld.length + 1)).includes(".")) throw new Error("www 같은 앞부분을 빼고 '이름.com' 처럼 적어 주세요.");
  if (!p) throw new Error("이 도메인 끝(TLD)은 아직 팔지 않아요.");
  return p * Math.max(1, Math.min(10, Math.round(years)));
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

export type DomainCheck = { domain: string; status: "available" | "taken" | "unknown" | "added"; priceKrw: number | null; /** 원가. 손님에게 보내지 않는다 */ costEur?: number | null };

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
    let priceKrw: number | null = null;
    try { priceKrw = priceOf(domain); } catch { priceKrw = null; }
    if (await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, domain) })) return { domain, status: "added" as const, priceKrw };
    if (priceKrw === null) return { domain, status: "unknown" as const, priceKrw };
    const hit = op?.find((x) => x.domain === domain), viaOp = hit?.status, costEur = hit?.costEur ?? null; priceKrw = listPrice(priceKrw, costEur, margin());
    return { domain, status: viaOp && viaOp !== "unknown" ? viaOp : await rdap(domain), priceKrw, costEur };
  }));
}

export const cleanNames = (l: (string | undefined)[]) => [...new Set(l.map((x) => (x ?? "").trim().toLowerCase()).filter(Boolean))];
/** 담은 도메인의 기간별 가격. 살 수 있는지는 주문할 때 다시 본다 */
export async function quoteDomains(raw: string[]): Promise<{ items: { domain: string; price: number }[]; plans: Plan[] }> {
  const names = cleanNames(raw); if (!names.length) throw new Error("도메인을 골라 주세요."); if (names.length > MAX_DOMAINS) throw new Error(`한 번에 ${MAX_DOMAINS}개까지 살 수 있어요.`);
  const op = openproviderReady() ? await opCheck(names).catch(() => null) : null, m = margin(), items = names.map((domain) => { const costEur = op?.find((x) => x.domain === domain)?.costEur ?? null; return { domain, costEur, price: listPrice(priceOf(domain), costEur, m) }; });
  return { items: items.map(({ domain, price }) => ({ domain, price })), plans: [1, 2, 3, 5].map((y) => planOf(items, y, m)) };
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
