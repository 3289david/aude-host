// Aude Link 중계 서버
// - PC 프로그램(aude-tunnel)이 CONTROL_PORT 로 붙어서 키를 보낸다 → 그 터널의 공개 포트를 연다.
// - 친구가 공개 포트로 접속하면 PC 에 "open" 을 보내고, PC 가 데이터 연결을 하나 더 열어 오면 둘을 잇는다.
// - TCP(자바 · 기타)는 그대로 잇고, UDP(베드락)는 [길이 2바이트 + 데이터] 묶음으로 실어 나른다.
// - 무료 / 프로 한도(동시 접속 수 · 속도)는 여기서 지킨다.
import net from "node:net";
import dgram from "node:dgram";
import { randomBytes } from "node:crypto";
import { authTunnel, touchTunnels, tunnelBlockLists, recordJoins } from "@aude/core/tunnels";

const CONTROL_PORT = Number(process.env.TUNNEL_CONTROL_PORT ?? 7700);
const BIND = process.env.TUNNEL_BIND ?? "0.0.0.0";
const OPEN_TIMEOUT = 10_000, UDP_IDLE = 60_000, PING_DEAD = 60_000;

type Agent = {
  id: string; token: string; ctl: net.Socket; maxConns: number; bytesPerSec: number;
  tcp?: net.Server; udp?: dgram.Socket; conns: Set<net.Socket>;
  pending: Map<string, (s: net.Socket, rest: Buffer) => void>;
  windowBytes: number; paused: Set<net.Socket>; bytes: number; lastPing: number;
  blocked: Set<string>; joinLog: boolean;
  udpPeers: Map<string, UdpPeer>;
};
type UdpPeer = { id: string; addr: string; port: number; sock?: net.Socket; queue: Buffer[]; last: number };

const agents = new Map<string, Agent>(); // tunnelId → agent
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
    if (a.conns.size >= a.maxConns || !admit(a, cleanIp(client.remoteAddress))) { client.destroy(); return; }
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
      blocked: new Set(r.blocked), joinLog: r.joinLog,
      conns: new Set(), pending: new Map(), windowBytes: 0, paused: new Set(), bytes: 0, lastPing: Date.now(), udpPeers: new Map(),
    };
    agents.set(a.id, a); byToken.set(a.token, a);
    if (r.udp) openUdp(a, r.tunnel.publicPort); else openTcp(a, r.tunnel.publicPort);
    send(s, { t: "ok", name: r.tunnel.name, address: r.address, localPort: r.tunnel.localPort, udp: r.udp, plan: r.plan.name, players: r.plan.players, speedKBps: r.plan.speedKBps });
    log("agent up", a.id, r.address);

    // 컨트롤 메시지 (ping)
    let buf = rest.toString("utf8");
    s.on("data", (c: Buffer) => {
      buf += c.toString("utf8");
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 1);
        try { if (JSON.parse(l).t === "ping") { a.lastPing = Date.now(); send(s, { t: "pong" }); } } catch { /* 무시 */ }
      }
      if (buf.length > 8192) s.destroy();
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
