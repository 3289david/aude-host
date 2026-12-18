// IPv6 주소 계산 (DB 없이). 화면에서도 쓴다.
import type { Ip6Rule } from "@aude/db/schema";

const MAX = (1n << 128n) - 1n;

/** "2001:db8::1" → 128비트 숫자 */
export function ip6ToBig(input: string): bigint {
  const a = input.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0]!;
  if (!/^[0-9a-f:]+$/.test(a) || a.includes(":::") || (a.match(/::/g) ?? []).length > 1) throw new Error(`IPv6 주소가 아니에요: ${input}`);
  const [head, tail] = a.includes("::") ? a.split("::") : [a, undefined];
  const h = head ? head.split(":") : [];
  const tl = tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : 8 - h.length - tl.length;
  if (fill < (tail === undefined ? 0 : 1) || h.length + tl.length + fill !== 8) throw new Error(`IPv6 주소가 아니에요: ${input}`);
  const parts = [...h, ...Array(fill).fill("0"), ...tl];
  let n = 0n;
  for (const p of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(p)) throw new Error(`IPv6 주소가 아니에요: ${input}`);
    n = (n << 16n) | BigInt(parseInt(p, 16));
  }
  return n;
}

/** 128비트 숫자 → 줄인 표기 (RFC 5952) */
export function bigToIp6(n: bigint): string {
  const g = Array.from({ length: 8 }, (_, i) => Number((n >> BigInt((7 - i) * 16)) & 0xffffn));
  let best = -1, bestLen = 1;
  for (let i = 0; i < 8;) {
    if (g[i] !== 0) { i++; continue; }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen) { best = i; bestLen = j - i; }
    i = j;
  }
  const hex = g.map((x) => x.toString(16));
  if (best < 0) return hex.join(":");
  return `${hex.slice(0, best).join(":")}::${hex.slice(best + bestLen).join(":")}`;
}

export function normalizeIp6(a: string): string {
  return bigToIp6(ip6ToBig(a));
}

export type Cidr = { net: bigint; len: number };

export function parseCidr(c: string): Cidr {
  const [a, l] = c.trim().split("/");
  const len = Number(l);
  if (!a || !Number.isInteger(len) || len < 0 || len > 128) throw new Error(`대역이 아니에요: ${c}`);
  const mask = len === 0 ? 0n : (MAX << BigInt(128 - len)) & MAX;
  return { net: ip6ToBig(a) & mask, len };
}

export const cidrStr = (c: Cidr) => `${bigToIp6(c.net)}/${c.len}`;
export const normalizeCidr = (c: string) => cidrStr(parseCidr(c));
const size = (len: number) => 1n << BigInt(128 - len);

export function inCidr(addr: string, cidr: string): boolean {
  const c = parseCidr(cidr);
  const n = ip6ToBig(addr);
  return n >= c.net && n < c.net + size(c.len);
}

export function overlaps(a: string, b: string): boolean {
  const x = parseCidr(a), y = parseCidr(b);
  return x.net < y.net + size(y.len) && y.net < x.net + size(x.len);
}

/** 대역 안의 index 번째 작은 대역 */
export function subnet(cidr: string, len: number, index: bigint | number): string {
  const c = parseCidr(cidr);
  if (len < c.len || len > 128) throw new Error("나눌 크기가 맞지 않아요.");
  const i = BigInt(index);
  if (i < 0n || i >= 1n << BigInt(len - c.len)) throw new Error("대역을 다 썼어요.");
  return cidrStr({ net: c.net + i * size(len), len });
}

export function subnetCount(cidr: string, len: number): bigint {
  return 1n << BigInt(len - parseCidr(cidr).len);
}

/** 대역 안에서 아무 주소나 (맨 앞 두 개는 건너뛴다). 정해진 순서로 주면 남이 쉽게 짐작하므로 무작위로 */
export function randomIn(cidr: string, rand: (bytes: number) => Uint8Array): string {
  const c = parseCidr(cidr);
  const bits = 128 - c.len;
  if (bits < 2) return bigToIp6(c.net);
  let r = 0n;
  for (const b of rand(16)) r = (r << 8n) | BigInt(b);
  r &= size(c.len) - 1n;
  if (r < 2n) r += 2n;
  return bigToIp6(c.net + r);
}

/** 역방향 DNS 이름: 2001:db8::1 → 1.0.0.0....8.b.d.0.1.0.0.2.ip6.arpa */
export function ptrName(addr: string): string {
  const hex = ip6ToBig(addr).toString(16).padStart(32, "0");
  return `${[...hex].reverse().join(".")}.ip6.arpa`;
}

/** 대역의 역방향 존 이름 (니블 단위로 내림) */
export function ptrZone(cidr: string): string {
  const c = parseCidr(cidr);
  const nibbles = Math.floor(c.len / 4);
  const hex = c.net.toString(16).padStart(32, "0").slice(0, nibbles);
  return `${[...hex].reverse().join(".")}.ip6.arpa`;
}

const PORTS_RE = /^(any|\d{1,5}(-\d{1,5})?(,\d{1,5}(-\d{1,5})?)*)$/;

/** 방화벽 규칙 검사. 고친 규칙을 돌려준다 */
export function cleanRules(rules: Ip6Rule[]): Ip6Rule[] {
  if (rules.length > 50) throw new Error("규칙은 50개까지 만들 수 있어요.");
  return rules.map((r) => {
    const ports = String(r.ports || "any").replace(/\s+/g, "");
    if (!PORTS_RE.test(ports)) throw new Error(`포트를 알아볼 수 없어요: ${r.ports}`);
    for (const p of ports === "any" ? [] : ports.split(/[,-]/)) if (Number(p) < 1 || Number(p) > 65535) throw new Error(`포트는 1부터 65535까지예요: ${p}`);
    let from = String(r.from || "any").trim().toLowerCase();
    if (from !== "any") from = from.includes("/") ? normalizeCidr(from) : `${normalizeIp6(from)}/128`;
    if (!["allow", "deny"].includes(r.action)) throw new Error("허용 또는 차단만 고를 수 있어요.");
    if (!["tcp", "udp", "any"].includes(r.proto)) throw new Error("TCP, UDP, 모두 중에서 골라 주세요.");
    return { action: r.action, proto: r.proto, ports, from, ...(r.note ? { note: String(r.note).slice(0, 40) } : {}) };
  });
}
