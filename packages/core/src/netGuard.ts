// 사용자가 넣은 주소로 우리 서버가 요청을 보낼 때(웹훅 등) 내부망 · 로컬 주소로 가지 못하게 막는다 (SSRF)
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function privateV4(ip: string) {
  const [a = 0, b = 0] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) return privateV4(ip);
  const v = ip.toLowerCase();
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]!);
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

/** http · https 둘 다 허용하는 버전 (가동 감시 · 짧은 링크) */
export async function assertPublicWebUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new Error("주소 형식이 올바르지 않아요. https:// 로 시작해 주세요."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("http · https 주소만 쓸 수 있어요.");
  if (u.username || u.password) throw new Error("주소에 아이디 · 비밀번호를 넣을 수 없어요.");
  await assertPublicHost(u.hostname);
  return u;
}
