// Aude Link 중계 서버
// - PC 프로그램(aude-tunnel)이 CONTROL_PORT 로 붙어서 키를 보낸다 → 그 터널의 공개 포트를 연다.
// - 친구가 공개 포트로 접속하면 PC 에 "open" 을 보내고, PC 가 데이터 연결을 하나 더 열어 오면 둘을 잇는다.
// - TCP(자바 · 기타)는 그대로 잇고, UDP(베드락)는 [길이 2바이트 + 데이터] 묶음으로 실어 나른다.
// - 무료 / 프로 한도(동시 접속 수 · 속도)는 여기서 지킨다.
import net from "node:net";
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import dgram from "node:dgram";
import { randomBytes } from "node:crypto";
import { authTunnel, touchTunnels, tunnelBlockLists, recordJoins, setTunnelLocalPortByToken } from "@aude/core/tunnels";

const CONTROL_PORT = Number(process.env.TUNNEL_CONTROL_PORT ?? 7700);
const BIND = process.env.TUNNEL_BIND ?? "0.0.0.0";
const OPEN_TIMEOUT = 10_000, UDP_IDLE = 60_000, PING_DEAD = 60_000;

type Agent = {
  id: string; token: string; ctl: net.Socket; maxConns: number; bytesPerSec: number;
  tcp?: net.Server; udp?: dgram.Socket; conns: Set<net.Socket>;
  pending: Map<string, (s: net.Socket, rest: Buffer) => void>;
  windowBytes: number; paused: Set<net.Socket>; bytes: number; lastPing: number;
  blocked: Set<string>; joinLog: boolean;
  // 프로: DDoS 보호 (IP 별 연결 수 · 속도 제한, 넘으면 잠시 차단)
  ddos: boolean; guard: Map<string, Guard>;
  // 웹 관리창
  logs: { n: number; line: string }[]; logN: number;
  status: { server: boolean; players: string[] | null; log: boolean; rcon: boolean; managed: boolean } | null;
  cmds: Map<string, (r: { out?: string; error?: string }) => void>;
  rpcs: Map<string, (r: { result?: unknown; error?: string }) => void>;
  udpPeers: Map<string, UdpPeer>;
};
type UdpPeer = { id: string; addr: string; port: number; sock?: net.Socket; queue: Buffer[]; last: number };

type Guard = { conns: number; win: number; newConns: number; pkts: number; bannedUntil: number };
const GUARD = {
  connsPerIp: Number(process.env.LINK_DDOS_CONNS_PER_IP ?? 8),      // 한 IP 동시 연결
  newPerSec: Number(process.env.LINK_DDOS_NEW_PER_SEC ?? 10),       // 한 IP 초당 새 연결
  udpPerSec: Number(process.env.LINK_DDOS_UDP_PER_SEC ?? 800),      // 한 IP 초당 UDP 패킷
  banMs: Number(process.env.LINK_DDOS_BAN_MIN ?? 10) * 60_000,
};
function guardOf(a: Agent, ip: string) {
  let g = a.guard.get(ip);
  if (!g) { g = { conns: 0, win: Date.now(), newConns: 0, pkts: 0, bannedUntil: 0 }; a.guard.set(ip, g); }
  const now = Date.now();
  if (now - g.win >= 1000) { g.win = now; g.newConns = 0; g.pkts = 0; }
  return g;
}
/** 프로: 이 연결을 받아도 되는지. 넘치면 그 IP 를 잠시 막는다 */
function ddosTcp(a: Agent, ip: string) {
  if (!a.ddos) return true;
  const g = guardOf(a, ip), now = Date.now();
  if (g.bannedUntil > now) return false;
  if (++g.newConns > GUARD.newPerSec || g.conns >= GUARD.connsPerIp) {
    g.bannedUntil = now + GUARD.banMs;
    if (a.joinLog) joins.push({ tunnelId: a.id, ip, blocked: true });
    log("ddos ban", a.id, ip);
    return false;
  }
  return true;
}
function ddosUdp(a: Agent, ip: string) {
  if (!a.ddos) return true;
  const g = guardOf(a, ip), now = Date.now();
  if (g.bannedUntil > now) return false;
  if (++g.pkts > GUARD.udpPerSec) { g.bannedUntil = now + GUARD.banMs; log("ddos ban udp", a.id, ip); return false; }
  return true;
}
setInterval(() => { const now = Date.now(); for (const a of agents.values()) for (const [ip, g] of a.guard) if (!g.conns && g.bannedUntil < now && now - g.win > 60_000) a.guard.delete(ip); }, 30_000).unref();

const agents = new Map<string, Agent>(); // tunnelId → agent
const webHosts = new Map<string, Agent>(); // 웹사이트 터널: 주소 → agent
// 프로 접속 기록 (30초마다 DB 로)
let joins: { tunnelId: string; ip: string; blocked: boolean }[] = [];
const cleanIp = (ip?: string) => (ip ?? "").replace(/^::ffff:/, "");
/** 들어와도 되는지 + 기록 */
function admit(a: Agent, ip: string) {
  const blocked = a.blocked.has(ip);
  if (a.joinLog && joins.length < 5000) joins.push({ tunnelId: a.id, ip, blocked });
  return !blocked;
}
const byToken = new Map<string, Agent>();
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
const send = (s: net.Socket, m: unknown) => { if (!s.destroyed) s.write(JSON.stringify(m) + "\n"); };

/** 첫 줄(JSON)을 읽고 나머지 바이트를 돌려준다 */
function firstLine(s: net.Socket, cb: (line: string, rest: Buffer) => void) {
  let buf = Buffer.alloc(0);
  const on = (c: Buffer) => {
    buf = Buffer.concat([buf, c]);
    const i = buf.indexOf(10);
    if (i < 0) { if (buf.length > 8192) s.destroy(); return; }
    s.off("data", on); s.pause();
    cb(buf.subarray(0, i).toString("utf8"), buf.subarray(i + 1));
  };
  s.on("data", on);
  s.setTimeout(15_000, () => s.destroy());
}

// ── 속도 제한: 초마다 창을 비우고 멈춘 소켓을 다시 흘린다
const over = (a: Agent) => a.bytesPerSec > 0 && a.windowBytes >= a.bytesPerSec;
setInterval(() => {
  for (const a of agents.values()) {
    a.windowBytes = 0;
    for (const s of a.paused) if (!s.destroyed) s.resume();
    a.paused.clear();
  }
}, 1000).unref();

function count(a: Agent, n: number, src?: net.Socket) {
  a.windowBytes += n; a.bytes += n;
  if (src && over(a)) { src.pause(); a.paused.add(src); }
}

function pipe(a: Agent, from: net.Socket, to: net.Socket) {
  from.on("data", (c: Buffer) => {
    count(a, c.length, from);
    if (!to.write(c)) { from.pause(); to.once("drain", () => { if (!over(a)) from.resume(); }); }
  });
  const end = () => { to.destroy(); from.destroy(); };
  from.on("close", end); from.on("error", end);
}

// ── 공개 TCP 포트
function openTcp(a: Agent, port: number) {
  const srv = net.createServer((client) => {
    const ip = cleanIp(client.remoteAddress);
    if (!ddosTcp(a, ip) || a.conns.size >= a.maxConns || !admit(a, ip)) { client.destroy(); return; }
    if (a.ddos) { const g = guardOf(a, ip); g.conns++; client.once("close", () => { g.conns = Math.max(0, g.conns - 1); }); }
    a.conns.add(client);
    client.on("close", () => a.conns.delete(client));
    client.on("error", () => client.destroy());
    client.pause();
    const id = randomBytes(12).toString("hex");
    const timer = setTimeout(() => { a.pending.delete(id); client.destroy(); }, OPEN_TIMEOUT);
    a.pending.set(id, (data, rest) => {
      clearTimeout(timer);
      if (rest.length) client.write(rest);
      pipe(a, client, data); pipe(a, data, client);
      client.resume(); data.resume();
    });
    send(a.ctl, { t: "open", id });
  });
  srv.on("error", (e) => { log("tcp listen failed", port, e.message); send(a.ctl, { t: "warn", msg: "공개 주소를 열지 못했어요. 잠시 뒤 다시 연결해요." }); a.ctl.destroy(); });
  srv.listen(port, BIND);
  a.tcp = srv;
}

// ── 공개 UDP 포트 (베드락)
function frame(b: Buffer) { const h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); }
function readFrames(s: net.Socket, first: Buffer, on: (b: Buffer) => void) {
  let buf = first;
  const drain = () => {
    while (buf.length >= 2) {
      const n = buf.readUInt16BE(0);
      if (buf.length < 2 + n) break;
      on(buf.subarray(2, 2 + n)); buf = buf.subarray(2 + n);
    }
  };
  drain();
  s.on("data", (c: Buffer) => { buf = Buffer.concat([buf, c]); drain(); });
}

function openUdp(a: Agent, port: number) {
  const sock = dgram.createSocket("udp4");
  sock.on("message", (msg, rinfo) => {
    if (!ddosUdp(a, rinfo.address)) return;
    const key = `${rinfo.address}:${rinfo.port}`;
    let p = a.udpPeers.get(key);
    if (!p) {
      if (a.udpPeers.size >= a.maxConns) return;
      if (a.blocked.has(rinfo.address)) return;
      admit(a, rinfo.address);
      p = { id: randomBytes(12).toString("hex"), addr: rinfo.address, port: rinfo.port, queue: [], last: Date.now() };
      a.udpPeers.set(key, p);
      const peer = p;
      a.pending.set(p.id, (data, rest) => {
        peer.sock = data;
        for (const q of peer.queue) data.write(frame(q));
        peer.queue = [];
        readFrames(data, rest, (b) => { count(a, b.length); peer.last = Date.now(); sock.send(b, peer.port, peer.addr); });
        data.on("close", () => a.udpPeers.delete(key)); data.on("error", () => data.destroy());
        data.resume();
      });
      send(a.ctl, { t: "open", id: p.id, udp: true });
    }
    p.last = Date.now();
    if (a.bytesPerSec > 0 && a.windowBytes >= a.bytesPerSec) return; // 넘치면 버린다 (UDP)
    count(a, msg.length);
    if (p.sock) p.sock.write(frame(msg)); else if (p.queue.length < 64) p.queue.push(msg);
  });
  sock.on("error", (e) => { log("udp bind failed", port, e.message); a.ctl.destroy(); });
  sock.bind(port, BIND);
  a.udp = sock;
}
setInterval(() => {
  const now = Date.now();
  for (const a of agents.values()) for (const [k, p] of a.udpPeers) if (now - p.last > UDP_IDLE) { p.sock?.destroy(); a.udpPeers.delete(k); }
}, 10_000).unref();

function close(a: Agent) {
  if (agents.get(a.id) === a) agents.delete(a.id);
  for (const [h, x] of webHosts) if (x === a) webHosts.delete(h);
  if (byToken.get(a.token) === a) byToken.delete(a.token);
  a.tcp?.close(); a.udp?.close();
  for (const c of a.conns) c.destroy();
  for (const p of a.udpPeers.values()) p.sock?.destroy();
  a.ctl.destroy();
}

// ── PC 프로그램이 붙는 곳
net.createServer((s) => {
  s.on("error", () => s.destroy());
  firstLine(s, async (line, rest) => {
    let m: { t?: string; token?: string; id?: string };
    try { m = JSON.parse(line); } catch { s.destroy(); return; }
    s.setTimeout(0);

    // 데이터 연결: 기다리던 open 에 붙인다
    if (m.t === "data" && m.token && m.id) {
      const a = byToken.get(m.token);
      const cb = a?.pending.get(m.id);
      if (!a || !cb) { s.destroy(); return; }
      a.pending.delete(m.id);
      cb(s, rest);
      return;
    }

    if (m.t !== "hello" || !m.token) { s.destroy(); return; }
    const r = await authTunnel(m.token).catch(() => ({ error: "잠시 문제가 있어요. 다시 연결할게요." } as const));
    if ("error" in r) { send(s, { t: "err", msg: r.error }); s.end(); return; }

    const old = agents.get(r.tunnel.id);
    if (old) { send(old.ctl, { t: "warn", msg: "다른 곳에서 같은 키로 연결해서 여기는 끊었어요." }); close(old); }
    const a: Agent = {
      id: r.tunnel.id, token: m.token, ctl: s, maxConns: r.maxPlayers, bytesPerSec: r.plan.speedKBps * 1024,
      blocked: new Set(r.blocked), joinLog: r.joinLog, ddos: r.ddos, guard: new Map(),
      logs: [], logN: 0, status: null, cmds: new Map(), rpcs: new Map(),
      conns: new Set(), pending: new Map(), windowBytes: 0, paused: new Set(), bytes: 0, lastPing: Date.now(), udpPeers: new Map(),
    };
    agents.set(a.id, a); byToken.set(a.token, a);
    if (r.webHost) webHosts.set(r.webHost.toLowerCase(), a);
    if (r.udp) openUdp(a, r.tunnel.publicPort); else openTcp(a, r.tunnel.publicPort);
    const pro = r.plan.id === "PRO";
    send(s, { t: "ok", name: r.tunnel.name, kind: r.tunnel.kind, pro, address: r.address, localPort: r.tunnel.localPort, udp: r.udp, plan: r.plan.name, players: r.plan.players, speedKBps: r.plan.speedKBps });
    log("agent up", a.id, r.address);

    // 컨트롤 메시지 (ping)
    let buf = rest.toString("utf8");
    s.on("data", (c: Buffer) => {
      buf += c.toString("utf8");
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 1);
        let msg: { t?: string; lines?: unknown; id?: string; out?: string; error?: string; server?: boolean; players?: unknown; log?: boolean; rcon?: boolean; port?: number; result?: unknown; managed?: boolean };
        try { msg = JSON.parse(l); } catch { continue; }
        if (msg.t === "ping") { a.lastPing = Date.now(); send(s, { t: "pong" }); }
        else if (msg.t === "setport") {
          // 앱에서 보낼 포트를 바꿨다 → 저장해서 대시보드에도 보이게
          const port = Number(msg.port);
          // 앱에서 포트 고르기는 프로 기능
          if (!pro) { send(s, { t: "port", ok: false, error: "앱에서 포트 고르기는 프로 플랜에서 쓸 수 있어요." }); continue; }
          void setTunnelLocalPortByToken(a.token, port).then((ok) => send(s, { t: "port", ok, localPort: port })).catch(() => send(s, { t: "port", ok: false }));
        }
        else if (msg.t === "log" && Array.isArray(msg.lines)) {
          for (const x of msg.lines.slice(-300)) a.logs.push({ n: ++a.logN, line: String(x).slice(0, 2000) });
          if (a.logs.length > 1000) a.logs.splice(0, a.logs.length - 1000);
        } else if (msg.t === "status") {
          a.status = { server: !!msg.server, players: Array.isArray(msg.players) ? msg.players.map(String).slice(0, 500) : null, log: !!msg.log, rcon: !!msg.rcon, managed: !!msg.managed };
        } else if (msg.t === "rpcres" && msg.id) {
          a.rpcs.get(msg.id)?.({ result: msg.result, error: msg.error }); a.rpcs.delete(msg.id);
        } else if (msg.t === "cmdres" && msg.id) {
          a.cmds.get(msg.id)?.({ out: msg.out, error: msg.error }); a.cmds.delete(msg.id);
        }
      }
      if (buf.length > 16 * 1024 * 1024) s.destroy();
    });
    s.on("close", () => { close(a); log("agent down", a.id); });
    s.resume();
  });
}).listen(CONTROL_PORT, BIND, () => log(`tunnel relay control on ${BIND}:${CONTROL_PORT}`));

// 접속 상태 · 쓴 양을 DB 에 남기고, 응답 없는 PC 는 끊는다
setInterval(() => {
  const now = Date.now();
  const rows: { id: string; bytes: number }[] = [];
  for (const a of agents.values()) {
    if (now - a.lastPing > PING_DEAD) { close(a); continue; }
    rows.push({ id: a.id, bytes: a.bytes }); a.bytes = 0;
  }
  if (rows.length) void touchTunnels(rows).catch((e) => log("touch failed", (e as Error).message));
  // 대시보드에서 바꾼 차단 목록 반영
  if (rows.length) void tunnelBlockLists(rows.map((r) => r.id)).then((m) => {
    for (const [id, ips] of m) { const a = agents.get(id); if (a) a.blocked = new Set(ips); }
  }).catch(() => undefined);
  const j = joins; joins = [];
  void recordJoins(j).catch((e) => log("joins failed", (e as Error).message));
}, 30_000).unref();

// ── 웹 관리창 API (웹 서버만 쓴다. TUNNEL_API_SECRET 로 확인)
const API_PORT = Number(process.env.TUNNEL_API_PORT ?? 7701);
const API_SECRET = process.env.TUNNEL_API_SECRET ?? "";
const okSecret = (h: string | undefined) => !!API_SECRET && !!h && h.length === API_SECRET.length && timingSafeEqual(Buffer.from(h), Buffer.from(API_SECRET));
const json = (res: http.ServerResponse, code: number, v: unknown) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };

http.createServer((req, res) => {
  if (!okSecret(req.headers["x-tunnel-secret"] as string | undefined)) return json(res, 403, { error: "forbidden" });
  const u = new URL(req.url ?? "/", "http://x");
  const m = u.pathname.match(/^\/tunnels\/([\w-]+)\/(console|command|rpc)$/);
  if (!m) return json(res, 404, { error: "not found" });
  const a = agents.get(m[1]!);
  if (m[2] === "console" && req.method === "GET") {
    if (!a) return json(res, 200, { connected: false });
    const after = Number(u.searchParams.get("after") ?? 0);
    return json(res, 200, { connected: true, status: a.status, lines: a.logs.filter((x) => x.n > after).slice(-500), last: a.logN });
  }
  // 웹 관리창 작업 (파일 · 백업 · 플러그인 · 설정 · 전원): 앱에 시키고 답을 기다린다
  if (m[2] === "rpc" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 8 * 1024 * 1024) req.destroy(); });
    req.on("end", () => {
      if (!a) return json(res, 200, { error: "Aude Link 앱이 꺼져 있어요." });
      let op = "", args: unknown = {};
      try { const j = JSON.parse(body); op = String(j.op ?? ""); args = j.args ?? {}; } catch { /* 빈 요청 */ }
      if (!/^[a-z]+\.[a-z]+$/.test(op)) return json(res, 400, { error: "잘못된 요청이에요." });
      const id = randomBytes(8).toString("hex");
      const timer = setTimeout(() => { a.rpcs.delete(id); json(res, 200, { error: "앱이 응답하지 않아요. 잠시 뒤 다시 시도해 주세요." }); }, 120_000);
      a.rpcs.set(id, (r) => { clearTimeout(timer); json(res, 200, r); });
      send(a.ctl, { t: "rpc", id, op, args });
    });
    return;
  }
  if (m[2] === "command" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 4096) req.destroy(); });
    req.on("end", () => {
      if (!a) return json(res, 200, { error: "Aude Link 프로그램이 꺼져 있어요." });
      let command = "";
      try { command = String(JSON.parse(body).command ?? "").slice(0, 1000); } catch { /* 빈 명령 */ }
      if (!command) return json(res, 400, { error: "명령어가 비었어요." });
      const id = randomBytes(8).toString("hex");
      const timer = setTimeout(() => { a.cmds.delete(id); json(res, 200, { error: "응답이 없어요. 잠시 뒤 다시 시도해 주세요." }); }, 8000);
      a.cmds.set(id, (r) => { clearTimeout(timer); json(res, 200, r); });
      send(a.ctl, { t: "cmd", id, command });
    });
    return;
  }
  json(res, 405, { error: "method" });
}).listen(API_PORT, BIND, () => log(`tunnel api on ${BIND}:${API_PORT}`));

// ── 웹사이트 터널: Cloudflare 가 https 를 받아 여기(80)로 넘긴다. Host 로 어느 PC 인지 찾는다
const HTTP_PORT = Number(process.env.TUNNEL_HTTP_PORT ?? 80);
const page = (code: number, title: string) => {
  const body = `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:sans-serif;background:#07080c;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${title}</h2><p style="color:#888">Aude Link</p></div>`;
  return `HTTP/1.1 ${code} ${code === 404 ? "Not Found" : "Bad Gateway"}\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`;
};
/**
 * 요청 하나에 연결 하나. Cloudflare 는 여러 사이트의 요청을 한 연결로 이어 보낼 수 있어서,
 * 이어 쓰기(keep-alive)를 끊어 다른 사이트 요청이 이 PC 로 새지 않게 한다. 웹소켓(Upgrade)은 그대로.
 */
function rewrite(head: Buffer, end: number, ip: string) {
  const CRLF = String.fromCharCode(13, 10);
  const lines = head.subarray(0, end).toString("latin1").split(CRLF);
  const upgrade = lines.some((l) => /^upgrade:/i.test(l));
  const kept = lines.filter((l, i) => i === 0 || !/^(x-forwarded-for|x-forwarded-proto|x-real-ip)\s*:/i.test(l) && (upgrade || !/^(connection|keep-alive|proxy-connection)\s*:/i.test(l)));
  if (!upgrade) kept.push("Connection: close");
  kept.push(`X-Forwarded-For: ${ip}`, "X-Forwarded-Proto: https", `X-Real-IP: ${ip}`);
  return Buffer.concat([Buffer.from(kept.join(CRLF) + CRLF + CRLF, "latin1"), head.subarray(end + 4)]);
}

net.createServer((client) => {
  client.on("error", () => client.destroy());
  let head = Buffer.alloc(0);
  const onData = (c: Buffer) => {
    head = Buffer.concat([head, c]);
    const end = head.indexOf("\r\n\r\n");
    if (end < 0) { if (head.length > 16384) client.destroy(); return; }
    client.off("data", onData); client.pause();
    const m = head.subarray(0, end).toString("latin1").match(/\r\nhost:\s*([^\r\n:]+)/i);
    const a = m ? webHosts.get(m[1]!.trim().toLowerCase()) : undefined;
    if (!a) { client.end(page(404, "연결된 사이트가 없어요")); return; }
    const ip = (head.subarray(0, end).toString("latin1").match(/\r\ncf-connecting-ip:\s*([^\r\n]+)/i)?.[1] ?? cleanIp(client.remoteAddress)).trim();
    if (a.conns.size >= a.maxConns || !admit(a, ip)) { client.end(page(502, "잠시 뒤 다시 시도해 주세요")); return; }
    a.conns.add(client); client.on("close", () => a.conns.delete(client));
    const id = randomBytes(12).toString("hex");
    const timer = setTimeout(() => { a.pending.delete(id); client.end(page(502, "사이트가 응답하지 않아요")); }, OPEN_TIMEOUT);
    a.pending.set(id, (data, rest) => {
      clearTimeout(timer);
      client.setTimeout(0); // 이어진 뒤에는 오래 열려 있어도 된다 (웹소켓 등)
      data.write(rewrite(head, end, ip)); // 받아 둔 요청부터 넘긴다
      if (rest.length) client.write(rest);
      pipe(a, client, data); pipe(a, data, client);
      client.resume(); data.resume();
    });
    send(a.ctl, { t: "open", id });
  };
  client.on("data", onData);
  client.setTimeout(30_000, () => client.destroy());
}).on("error", (e) => log("http listen failed", HTTP_PORT, e.message)).listen(HTTP_PORT, BIND, () => log(`tunnel web on ${BIND}:${HTTP_PORT}`));
