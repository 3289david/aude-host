// 도메인 사기: 등록 가능 여부(RDAP) · 가격 · 결제 뒤 등록 처리.
// 등록 업체는 OpenProvider. 설정돼 있으면 확인 · 등록을 API 로 바로 하고, 아니면(또는 실패하면) 관리자 대기열에 넣어 손으로 등록한다.
// 네임서버는 처음부터 Cloudflare 것으로 등록해서, 등록이 끝나면 DNS · 보안 · 메일을 바로 쓸 수 있다.
import { db, t, eq } from "@aude/db";
import { cf } from "./cloudflare";
import { env } from "./env";
import { notify } from "./discord";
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

export function priceOf(domain: string, years = 1) {
  const p = domainPrices()[tldOf(domain)];
  if (!p) throw new Error("이 도메인 끝(TLD)은 아직 팔지 않아요.");
  return p * Math.max(1, Math.min(10, Math.round(years)));
}

/** RDAP 로 확인: 등록된 기록이 없으면 살 수 있다 */
async function rdap(domain: string): Promise<"available" | "taken" | "unknown"> {
  const urls = [`https://rdap.org/domain/${domain}`, ...(domain.endsWith(".kr") ? [`https://rdap.kisa.or.kr/rdap/domain/${domain}`] : [])];
  for (const u of urls) {
    const r = await fetch(u, { headers: { accept: "application/rdap+json" }, signal: AbortSignal.timeout(6000) }).catch(() => null);
    if (!r) continue;
    if (r.status === 404) return "available";
    if (r.ok) return "taken";
  }
  return "unknown";
}

export type DomainCheck = { domain: string; status: "available" | "taken" | "unknown" | "added"; priceKrw: number | null };

/** "mybrand" 이나 "mybrand.com" 을 넣으면 여러 끝(TLD)으로 확인 */
export async function searchDomains(raw: string): Promise<DomainCheck[]> {
  const q = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  const label = q.split(".")[0]!.replace(/[^a-z0-9-]/g, "");
  if (label.length < 2 || label.length > 63) throw new Error("이름을 2~63자 영문 · 숫자 · - 로 적어 주세요.");
  const want = q.includes(".") ? [q] : [];
  const names = [...new Set([...want, ...["com", "kr", "co.kr", "net", "io", "dev", "app", "xyz"].map((x) => `${label}.${x}`)])].filter((d) => HOST_RE.test(d)).slice(0, 9);
  // OpenProvider 가 있으면 한 번에 정확하게, 없으면 RDAP 로
  const op = openproviderReady() ? await opCheck(names).catch(() => null) : null;
  return Promise.all(names.map(async (domain) => {
    let priceKrw: number | null = null;
    try { priceKrw = priceOf(domain); } catch { priceKrw = null; }
    if (await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, domain) })) return { domain, status: "added" as const, priceKrw };
    if (priceKrw === null) return { domain, status: "unknown" as const, priceKrw };
    const viaOp = op?.find((x) => x.domain === domain)?.status;
    return { domain, status: viaOp && viaOp !== "unknown" ? viaOp : await rdap(domain), priceKrw };
  }));
}

/** 결제가 끝난 도메인 주문 처리: Cloudflare 존을 만들어 두고 관리자에게 등록을 맡긴다 */
export async function fulfillDomain(order: { id: string; userId: string; payload: { domain?: string; years?: number; workspaceId?: string } }) {
  const domain = order.payload.domain!;
  let z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, domain) });
  if (!z) {
    const cz = await cf<{ id: string; name_servers: string[] }>("POST", "/zones", { name: domain, account: { id: env("CF_ACCOUNT_ID") }, type: "full" }).catch(() => null);
    [z] = await db.insert(t.dnsZones).values({
      ownerId: order.userId, workspaceId: order.payload.workspaceId ?? null, name: domain, cfZoneId: cz?.id ?? null,
      nameServers: cz?.name_servers ?? [], status: "REGISTERING", purchased: true,
    }).returning();
  }
  // OpenProvider 로 바로 등록 (네임서버는 Cloudflare 것으로)
  if (openproviderReady() && z!.nameServers.length) {
    try {
      const r = await opRegister(domain, order.payload.years ?? 1, z!.nameServers);
      const exp = r.expiration_date ? new Date(r.expiration_date) : new Date(Date.now() + (order.payload.years ?? 1) * 365 * 86400_000);
      await db.update(t.dnsZones).set({ status: "PENDING", expiresAt: exp }).where(eq(t.dnsZones.id, z!.id));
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
