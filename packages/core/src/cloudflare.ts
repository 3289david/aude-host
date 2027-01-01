// Cloudflare API: 서브도메인 DNS 레코드 + 커스텀 도메인(Cloudflare for SaaS custom hostnames) SSL
import { env } from "./env";

type CfResp<T> = { success: boolean; errors: { code: number; message: string }[]; result: T };

export async function cf<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method,
    headers: { Authorization: `Bearer ${env("CF_API_TOKEN")}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json()) as CfResp<T>;
  if (!data.success) throw new Error(`도메인 설정 오류: ${data.errors.map((e) => e.message).join(", ")}`);
  return data.result;
}

/** 서브도메인으로 쓸 수 있는 도메인들. SUBDOMAIN_BASE / SUBDOMAIN_BASES 로 추가. 새 주소에 무엇을 쓸지는 baseFor 가 정한다 */
export function subdomainBases(): string[] {
  const list = [...(process.env.SUBDOMAIN_BASES || "mine.pub,krl.kr").split(","), process.env.SUBDOMAIN_BASE ?? ""];
  const bases = [...new Set(list.map((x) => x.trim().toLowerCase()).filter(Boolean))];
  // 맨 앞이 기본 주소다. 환경변수에 적힌 순서와 상관없이 mine.pub 를 먼저 쓴다
  return bases.includes("mine.pub") ? ["mine.pub", ...bases.filter((x) => x !== "mine.pub")] : bases;
}

/** 새 주소의 기본 도메인: 마인크래프트 서버는 mine.pub, 나머지(봇 · DB · 웹호스팅 …)는 krl.kr. 기본값일 뿐 손님은 어느 쪽이든 고를 수 있다 */
export function baseFor(category?: string | null): string {
  const bases = subdomainBases(), want = category === "MINECRAFT" ? "mine.pub" : "krl.kr";
  return bases.includes(want) ? want : bases[0] ?? want;
}
/** 고를 수 있는 도메인 전부. 기본 도메인이 맨 앞 */
export const basesFor = (category?: string | null) => { const d = baseFor(category); return [d, ...subdomainBases().filter((b) => b !== d)]; };

/** CF_ZONES="krl.kr=zoneId,mine.pub=zoneId" 로 도메인별 존을 지정. 없으면 CF_ZONE_ID */
export function zoneFor(base?: string): string {
  const map = Object.fromEntries((process.env.CF_ZONES ?? "").split(",").map((x) => x.split("=").map((y) => y.trim())).filter((x) => x.length === 2 && x[0]) as [string, string][]);
  return (base && map[base]) || env("CF_ZONE_ID");
}
const zone = () => zoneFor();

export type DnsRecord = { id: string; type: string; name: string; content: string };

export const cloudflare = {
  baseDomain: () => subdomainBases()[0] ?? env("SUBDOMAIN_BASE"),

  // 레코드 ID 는 기본 존이면 "id", 다른 존이면 "zoneId/id" 로 저장한다
  async createRecord(rec: { type: "A" | "AAAA" | "CNAME" | "SRV" | "PTR"; name: string; content?: string; proxied?: boolean; data?: Record<string, unknown>; ttl?: number }, base?: string) {
    const z = zoneFor(base);
    const r = await cf<DnsRecord>("POST", `/zones/${z}/dns_records`, { ttl: 1, ...rec });
    return z === process.env.CF_ZONE_ID ? r : { ...r, id: `${z}/${r.id}` };
  },
  async deleteRecord(id: string) {
    const [z, rid] = id.includes("/") ? id.split("/") : [zone(), id];
    return cf<{ id: string }>("DELETE", `/zones/${z}/dns_records/${rid}`);
  },
  async findRecords(name: string, base?: string) {
    return cf<DnsRecord[]>("GET", `/zones/${zoneFor(base)}/dns_records?name=${encodeURIComponent(name)}`);
  },

  // 마인크래프트: A 레코드 + _minecraft._tcp SRV 로 포트 없이 접속
  async createGameSubdomain(sub: string, ip: string, port: number, base = subdomainBases()[0]!): Promise<string[]> {
    const host = `${sub}.${base}`;
    const ids: string[] = [];
    const a = await this.createRecord({ type: "A", name: host, content: ip, proxied: false }, base);
    ids.push(a.id);
    try {
      const srv = await this.createRecord({
        type: "SRV",
        name: `_minecraft._tcp.${host}`,
        data: { priority: 0, weight: 5, port, target: host },
      }, base);
      ids.push(srv.id);
    } catch (e) {
      await this.deleteRecord(a.id).catch(() => undefined);
      throw e;
    }
    return ids;
  },

  // 웹 앱: 프록시된 A 레코드 (Cloudflare 가 SSL 처리)
  async createWebSubdomain(sub: string, ip: string, base = subdomainBases()[0]!): Promise<string[]> {
    const rec = await this.createRecord({ type: "A", name: `${sub}.${base}`, content: ip, proxied: true }, base);
    return [rec.id];
  },

  // Cloudflare for SaaS: 사용자 도메인 → CNAME 으로 fallback origin 연결, SSL 자동 발급
  async createCustomHostname(hostname: string) {
    return cf<{ id: string; hostname: string; ssl: { status: string; validation_records?: { txt_name: string; txt_value: string }[] }; ownership_verification?: { name: string; value: string; type: string } }>(
      "POST",
      `/zones/${zone()}/custom_hostnames`,
      { hostname, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } },
    );
  },
  async getCustomHostname(id: string) {
    return cf<{ id: string; hostname: string; status: string; ssl: { status: string } }>("GET", `/zones/${zone()}/custom_hostnames/${id}`);
  },
  async deleteCustomHostname(id: string) {
    return cf<{ id: string }>("DELETE", `/zones/${zone()}/custom_hostnames/${id}`);
  },
  cnameTarget: () => env("CF_SAAS_CNAME_TARGET"), // 예: proxy.audest.kr
};
