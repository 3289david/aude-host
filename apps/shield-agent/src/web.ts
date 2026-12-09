// 웹 Shield: Cloudflare Tunnel 뒤에서 고객별 규칙을 적용하고 앱으로 넘기는 프록시
//   - 진짜 방문자 IP · 나라: CF-Connecting-IP · CF-IPCountry (Tunnel 로만 들어오므로 믿을 수 있다)
//   - IP 차단/허용 · 나라 차단/허용 · IP 당 1분 요청 수 · 공격 모드
//   - WebSocket 도 그대로 넘긴다
//   - 1분 한도의 3배를 넘게 보내는 IP 는 30분 막고 관리 서버에 알린다 (Cloudflare 에서도 막히게 됨)
import http from "node:http";
import net from "node:net";

export type Host = { host: string; serverId: string; target: string; rpm: number; blockCountries: string[]; allowCountries: string[]; underAttack: boolean; block: string[]; allow: string[] };
export type WebConfig = { emergency: boolean; hosts: Host[] };
type Ev = { serverId?: string; kind: string; ip?: string; count?: number; detail?: unknown };
type Ban = { serverId?: string; ip: string; minutes: number; reason: string };
const BAN_MIN = 30, BAN_FACTOR = 3;

const ipToInt = (ip: string) => ip.split(".").reduce((a, o) => (a << 8) + (Number(o) & 255), 0) >>> 0;
function inCidr(ip: string, cidr: string) {
  if (!cidr.includes("/")) return ip === cidr;
  if (ip.includes(":")) return false;
  const [n, b] = cidr.split("/");
  const bits = Number(b);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipToInt(ip) & mask) === (ipToInt(n!) & mask);
}

const page = (status: number, title: string, msg: string) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#05060a;color:#fff;font-family:system-ui,sans-serif;text-align:center"><div><div style="font-size:48px">🛡️</div><h1 style="margin:.4em 0">${title}</h1><p style="color:#9aa">${msg}</p><p style="color:#555;font-size:12px">Audefend · ${status}</p></div>`;

export function startWebShield(port: number, push: (e: Ev) => void, pushBan: (b: Ban) => void = () => undefined) {
  // 자동 차단: "호스트|IP" → 풀리는 시각
  const banned = new Map<string, number>();
  setInterval(() => { const now = Date.now(); for (const [k, u] of banned) if (u <= now) banned.delete(k); }, 60_000).unref();
  let hosts = new Map<string, Host>();
  // IP+호스트 → 이번 1분 요청 수
  let win = Date.now();
  const hits = new Map<string, number>();
  const tally = new Map<string, { serverId: string; kind: string; ip: string; n: number }>();
  const note = (h: Host, kind: string, ip: string) => {
    const k = `${h.serverId}|${kind}|${ip}`;
    const t = tally.get(k);
    if (t) t.n++; else tally.set(k, { serverId: h.serverId, kind, ip, n: 1 });
  };
  setInterval(() => {
    hits.clear(); win = Date.now();
    for (const t of tally.values()) push({ serverId: t.serverId, kind: t.kind, ip: t.ip, count: t.n });
    tally.clear();
  }, 60_000);

  /** 통과면 null, 막으면 [상태, 제목, 설명] */
  function check(h: Host, ip: string, country: string): [number, string, string] | null {
    if (h.allow.some((c) => inCidr(ip, c))) return null;
    if (h.block.some((c) => inCidr(ip, c))) { note(h, "blocked", ip); return [403, "접근이 막혔어요", "이 사이트 관리자가 접속을 막았어요."]; }
    if (h.allowCountries.length && !h.allowCountries.includes(country)) { note(h, "blocked", ip); return [403, "이 나라에서는 볼 수 없어요", "사이트 관리자가 허용한 나라에서만 열려요."]; }
    if (h.blockCountries.includes(country)) { note(h, "blocked", ip); return [403, "이 나라에서는 볼 수 없어요", "사이트 관리자가 막은 나라예요."]; }
    const k = `${h.host}|${ip}`;
    if ((banned.get(k) ?? 0) > Date.now()) { note(h, "blocked", ip); return [403, "잠시 막혔어요", "요청을 너무 많이 보내서 30분 동안 막았어요."]; }
    const n = (hits.get(k) ?? 0) + 1;
    hits.set(k, n);
    if (n > h.rpm * BAN_FACTOR && !banned.has(k)) {
      banned.set(k, Date.now() + BAN_MIN * 60_000);
      pushBan({ serverId: h.serverId, ip, minutes: BAN_MIN, reason: "웹 요청 한도를 크게 넘었어요" });
      push({ serverId: h.serverId, kind: "banned", ip, detail: { minutes: BAN_MIN, via: "web" } });
    }
    if (n > h.rpm) { note(h, "rate_limited", ip); return [429, "요청이 너무 많아요", `잠시 뒤 다시 열어 주세요. (${Math.ceil((60_000 - (Date.now() - win)) / 1000)}초)`]; }
    return null;
  }

  const who = (req: http.IncomingMessage) => {
    const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "");
    const ip = (local && String(req.headers["cf-connecting-ip"] ?? "")) || req.socket.remoteAddress || "";
    return { ip: ip.replace(/^::ffff:/, ""), country: String(req.headers["cf-ipcountry"] ?? "").toUpperCase() };
  };

  const server = http.createServer((req, res) => {
    const h = hosts.get(String(req.headers.host ?? "").split(":")[0]!.toLowerCase());
    if (!h) { res.writeHead(404, { "content-type": "text/html; charset=utf-8" }).end(page(404, "연결된 서비스가 없어요", "주소를 다시 확인해 주세요.")); return; }
    const { ip, country } = who(req);
    const deny = check(h, ip, country);
    if (deny) { res.writeHead(deny[0], { "content-type": "text/html; charset=utf-8", "retry-after": "60" }).end(page(...deny)); return; }
    const url = new URL(req.url ?? "/", h.target);
    const up = http.request(url, { method: req.method, headers: { ...req.headers, "x-forwarded-for": ip, "x-real-ip": ip, "x-forwarded-proto": "https" } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    up.on("error", () => { if (!res.headersSent) res.writeHead(502, { "content-type": "text/html; charset=utf-8" }).end(page(502, "서비스가 응답하지 않아요", "서버가 켜져 있는지 확인해 주세요.")); });
    req.pipe(up);
  });

  // WebSocket
  server.on("upgrade", (req, socket, head) => {
    const h = hosts.get(String(req.headers.host ?? "").split(":")[0]!.toLowerCase());
    const { ip, country } = who(req);
    if (!h || check(h, ip, country)) { socket.destroy(); return; }
    const t = new URL(h.target);
    const up = net.connect(Number(t.port || 80), t.hostname, () => {
      const lines = [`${req.method} ${req.url} HTTP/1.1`, ...Object.entries({ ...req.headers, "x-forwarded-for": ip }).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`), "", ""];
      up.write(lines.join("\r\n"));
      if (head?.length) up.write(head);
      up.pipe(socket); socket.pipe(up);
    });
    up.on("error", () => socket.destroy());
    socket.on("error", () => up.destroy());
  });

  server.listen(port, "127.0.0.1", () => console.log(`[shield] 웹 Shield 프록시 127.0.0.1:${port}`));
  return {
    update(cfg: WebConfig) { hosts = new Map(cfg.hosts.map((h) => [h.host.toLowerCase(), h])); },
  };
}
