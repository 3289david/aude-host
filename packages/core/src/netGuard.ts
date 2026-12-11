// 사용자가 넣은 주소로 우리 서버가 요청을 보낼 때(웹훅 등) 내부망 · 로컬 주소로 가지 못하게 막는다 (SSRF)
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function privateV4(ip: string) {
  const [a = 0, b = 0] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

/** IPv6 를 8 개의 16비트 숫자로 (형식이 틀리면 null) */
function v6Words(v: string): number[] | null {
  let s = v.split("%")[0]!;
  const dotted = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const p = dotted[1]!.split(".").map(Number);
    if (p.some((x) => x > 255)) return null;
    s = s.slice(0, -dotted[1]!.length) + `${((p[0]! << 8) | p[1]!).toString(16)}:${((p[2]! << 8) | p[3]!).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const part = (x: string) => (x ? x.split(":") : []);
  const head = part(halves[0]!), tail = halves.length === 2 ? part(halves[1]!) : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const words = [...head, ...Array(fill).fill("0"), ...tail].map((x) => (/^[0-9a-f]{1,4}$/.test(x) ? parseInt(x, 16) : NaN));
  return words.length === 8 && words.every((n) => !Number.isNaN(n)) ? words : null;
}

const v4Of = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

function embeddedV4(v: string): string | null {
  const w = v6Words(v);
  if (!w) return null;
  const zeros = (n: number) => w.slice(0, n).every((x) => x === 0);
  if (zeros(5) && (w[5] === 0xffff || w[5] === 0)) return v4Of(w[6]!, w[7]!); // ::ffff:a.b.c.d · ::a.b.c.d
  if (w[0] === 0x64 && w[1] === 0xff9b) return v4Of(w[6]!, w[7]!); // NAT64
  if (w[0] === 0x2002) return v4Of(w[1]!, w[2]!); // 6to4
  return null;
}

export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) return privateV4(ip);
  const v = ip.toLowerCase();
  // IPv4 를 품은 IPv6 (::ffff:127.0.0.1, ::ffff:7f00:1, ::127.0.0.1, 64:ff9b::7f00:1, 2002:7f00:1::) 는 안의 IPv4 로 판단한다
  const embedded = embeddedV4(v);
  if (embedded) return privateV4(embedded);
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
}

/** https 이고 공개 인터넷 주소일 때만 통과. 아니면 한국어 오류 */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("주소 형식이 올바르지 않아요."); }
  if (u.protocol !== "https:") throw new Error("https 주소만 쓸 수 있어요.");
  if (u.username || u.password) throw new Error("주소에 아이디 · 비밀번호를 넣을 수 없어요.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error("내부 주소로는 보낼 수 없어요.");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((r) => r.address);
  if (!ips.length) throw new Error("주소를 찾을 수 없어요. 철자를 확인해 주세요.");
  if (ips.some(isPrivateIp)) throw new Error("내부 주소로는 보낼 수 없어요.");
  return u;
}

/** 호스트 이름이 공개 인터넷 주소인지 확인하고 IP 목록을 돌려준다 */
export async function assertPublicHost(hostRaw: string): Promise<string[]> {
  const host = hostRaw.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || /^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error("내부 주소는 쓸 수 없어요.");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((r) => r.address);
  if (!ips.length) throw new Error("주소를 찾을 수 없어요. 철자를 확인해 주세요.");
  if (ips.some(isPrivateIp)) throw new Error("내부 주소는 쓸 수 없어요.");
  return ips;
}
