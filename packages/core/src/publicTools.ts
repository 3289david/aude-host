// 누구나 쓰는 도구 (로그인 없이): 마크 서버 상태 · DNS 조회 · 포트 확인
// 우리 서버가 손님 대신 바깥으로 연결하는 거라, 내부 주소는 막고(netGuard) 호출 수도 제한한다(API 쪽).
import { Socket, isIP } from "node:net";
import { resolveSrv, resolve4, resolve6, resolveCname, resolveMx, resolveTxt, resolveNs } from "node:dns/promises";
import { assertPublicHost } from "./netGuard";
import { mcPing, type McStatus } from "./showcase";

/** DNS 가 오래 걸리면 끊는다 */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([p.catch(() => fallback), new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);
}

const HOST_RE = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

/** "play.example.com", "play.example.com:25566", "1.2.3.4:25565" → host · port (포트가 없으면 SRV → 25565) */
export async function parseMcAddress(raw: string): Promise<{ host: string; port: number; srv: boolean; connectHost: string }> {
  const s = raw.trim().toLowerCase().replace(/^minecraft:\/\//, "");
  const m = s.match(/^([^:\s/]+)(?::(\d{1,5}))?$/);
  if (!m || (!HOST_RE.test(m[1]!) && isIP(m[1]!) !== 4)) throw new Error("서버 주소를 확인해 주세요. (예: play.example.com)");
  const host = m[1]!;
  if (m[2]) { const port = Number(m[2]); if (port < 1 || port > 65535) throw new Error("포트 번호가 올바르지 않아요."); return { host, port, srv: false, connectHost: host }; }
  if (!isIP(host)) {
    const srv = await within(resolveSrv(`_minecraft._tcp.${host}`), 3000, []);
    if (srv[0]) return { host, port: srv[0].port, srv: true, connectHost: srv[0].name.replace(/\.$/, "") };
  }
  return { host, port: 25565, srv: false, connectHost: host };
}

export type McCheck = { address: string; host: string; port: number; srv: boolean; ip: string; online: boolean; latencyMs: number | null; status: McStatus | null; error: string | null };

export async function checkMcServer(raw: string): Promise<McCheck> {
  const a = await parseMcAddress(raw);
  const [ip] = await assertPublicHost(a.connectHost);
  const start = Date.now();
  try {
    const status = await mcPing(ip!, a.port, 5000, a.connectHost);
    return { address: raw.trim(), host: a.host, port: a.port, srv: a.srv, ip: ip!, online: true, latencyMs: Date.now() - start, status, error: null };
  } catch (e) {
    const msg = (e as Error).message;
    const error = msg === "timeout" ? "응답이 없어요 (서버가 꺼져 있거나 방화벽에 막혀 있어요)" : /ECONNREFUSED/.test(msg) ? "연결이 거부됐어요 (그 포트에서 서버가 안 켜져 있어요)" : "서버 목록 정보를 받지 못했어요";
    return { address: raw.trim(), host: a.host, port: a.port, srv: a.srv, ip: ip!, online: false, latencyMs: null, status: null, error };
  }
}

export type DnsResult = { name: string; records: { type: string; value: string }[] };

export async function lookupDns(raw: string): Promise<DnsResult> {
  const name = raw.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
  if (!HOST_RE.test(name)) throw new Error("도메인을 확인해 주세요. (예: example.com)");
  const out: { type: string; value: string }[] = [];
  const add = (type: string, vals: string[]) => vals.forEach((value) => out.push({ type, value }));
  const [a, aaaa, cname, mx, txt, ns, srv] = await Promise.all([
    resolve4(name).catch(() => []), resolve6(name).catch(() => []), resolveCname(name).catch(() => []),
    resolveMx(name).catch(() => []), resolveTxt(name).catch(() => []), resolveNs(name).catch(() => []),
    resolveSrv(`_minecraft._tcp.${name}`).catch(() => []),
  ]);
  add("A", a); add("AAAA", aaaa); add("CNAME", cname);
  add("MX", mx.sort((x, y) => x.priority - y.priority).map((x) => `${x.priority} ${x.exchange}`));
  add("TXT", txt.map((x) => x.join("").slice(0, 300)));
  add("NS", ns);
  add("SRV (마크)", srv.map((x) => `${x.name}:${x.port}`));
  return { name, records: out };
}

export async function checkPort(rawHost: string, port: number): Promise<{ host: string; ip: string; port: number; open: boolean; latencyMs: number | null; error: string | null }> {
  const host = rawHost.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, "");
  if (!HOST_RE.test(host) && isIP(host) !== 4) throw new Error("주소를 확인해 주세요.");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("포트 번호가 올바르지 않아요.");
  const [ip] = await assertPublicHost(host);
  return new Promise((resolve) => {
    const s = new Socket(); const start = Date.now();
    const end = (open: boolean, error: string | null) => { s.destroy(); resolve({ host, ip: ip!, port, open, latencyMs: open ? Date.now() - start : null, error }); };
    s.setTimeout(5000, () => end(false, "응답 없음 (닫혀 있거나 방화벽에 막혀 있어요)"));
    s.once("error", (e) => end(false, /ECONNREFUSED/.test(e.message) ? "연결 거부 (그 포트에서 아무것도 안 켜져 있어요)" : "연결 실패"));
    s.connect(port, ip!, () => end(true, null));
  });
}
