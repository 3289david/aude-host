// 가짜 마인크래프트 서버를 띄워 놓고 실드를 통해 정상 접속/공격 상황을 재현한다.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import net, { type AddressInfo } from "node:net";
import { createShield, type ShieldConfig } from "../src/shield";
import { handshakePacket, packet, writeString, readFrame, readVarInt, NeedMore } from "../src/protocol";

// ── 가짜 게임 서버: 상태 요청엔 MOTD 로 답하고, 로그인은 받은 바이트를 기록한다
type Fake = { port: number; statusHits: number; logins: Buffer[]; close: () => Promise<void> };
async function fakeServer(): Promise<Fake> {
  const st: Fake = { port: 0, statusHits: 0, logins: [], close: async () => undefined };
  const socks = new Set<net.Socket>();
  const srv = net.createServer((s) => {
    socks.add(s); s.on("close", () => socks.delete(s));
    let buf = Buffer.alloc(0);
    s.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      // 상태 요청: 핸드셰이크(다음=1) 뒤 빈 0x00 패킷
      try {
        const h = readFrame(buf, 1 << 16);
        const nextState = h.body[h.body.length - 1];
        if (nextState === 1) {
          const rest = buf.subarray(h.raw.length);
          if (rest.length >= 2) {
            st.statusHits++;
            s.write(packet(0x00, writeString(JSON.stringify({ version: { name: "Paper 1.21", protocol: 767 }, players: { max: 20, online: 3 }, description: { text: "가짜 서버" } }))));
          }
          return;
        }
      } catch (e) { if (!(e instanceof NeedMore)) { /* PROXY 헤더가 앞에 붙은 경우 */ } }
      st.logins.push(Buffer.from(buf));
      s.write(Buffer.from("WELCOME"));
    });
    s.on("error", () => undefined);
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  st.port = (srv.address() as AddressInfo).port;
  st.close = () => { for (const x of socks) x.destroy(); return new Promise((r) => srv.close(() => r())); };
  return st;
}

async function startShield(backendPort: number, cfg: Partial<ShieldConfig> = {}) {
  const sh = createShield({
    resolve: async (h) => (h === "play.test" ? { host: "127.0.0.1", port: backendPort } : null),
    config: { attackCps: 10_000, ...cfg },
  });
  await new Promise<void>((r) => sh.server.listen(0, "127.0.0.1", r));
  return { sh, port: (sh.server.address() as AddressInfo).port };
}

/** 소켓을 열고 bytes 를 보낸 뒤, 닫힐 때까지(또는 ms 동안) 받은 데이터를 돌려준다 */
function talk(port: number, bytes: Buffer, ms = 800): Promise<{ data: Buffer; closed: boolean }> {
  return new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    let data = Buffer.alloc(0), closed = false;
    s.on("connect", () => { if (bytes.length) s.write(bytes); });
    s.on("data", (d) => { data = Buffer.concat([data, d]); });
    s.on("close", () => { closed = true; clearTimeout(timer); resolve({ data, closed }); });
    s.on("error", () => undefined);
    const timer = setTimeout(() => { s.destroy(); resolve({ data, closed }); }, ms);
  });
}

const statusReq = (host = "play.test") => Buffer.concat([handshakePacket(767, host, 25565, 1), packet(0x00)]);
const pingReq = () => { const b = Buffer.alloc(8); b.writeBigInt64BE(123456789n); return packet(0x01, b); };
const loginReq = (name: string, host = "play.test") => Buffer.concat([handshakePacket(767, host, 25565, 2), packet(0x00, writeString(name), Buffer.alloc(16))]);
const textOf = (data: Buffer) => { const f = readFrame(data, 1 << 18); const n = readVarInt(f.body, 0); return f.body.toString("utf8", n.size, n.size + n.value); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const fake = await fakeServer();
after(() => fake.close());

test("서버 목록 핑: 실드가 답하고, 두 번째부터는 캐시로 답해 게임 서버에 닿지 않는다", async () => {
  const { sh, port } = await startShield(fake.port);
  const before = fake.statusHits;
  const a = await talk(port, Buffer.concat([statusReq(), pingReq()]));
  assert.match(textOf(a.data), /가짜 서버/);
  // 핑 응답(pong)도 함께 왔는지
  const first = readFrame(a.data, 1 << 18);
  const pongFrame = readFrame(a.data.subarray(first.raw.length), 64);
  assert.equal(pongFrame.id, 0x01);
  assert.equal(pongFrame.body.readBigInt64BE(0), 123456789n);
  await talk(port, Buffer.concat([statusReq(), pingReq()]));
  await talk(port, Buffer.concat([statusReq(), pingReq()]));
  assert.equal(fake.statusHits - before, 1, "게임 서버에는 한 번만 물어봐야 함");
  assert.equal(sh.stats().statusFromCache, 2);
  await sh.close();
});

test("정상 로그인은 핸드셰이크+로그인 패킷 그대로 게임 서버로 넘어가고 이후 데이터도 이어진다", async () => {
  const { sh, port } = await startShield(fake.port);
  const n = fake.logins.length;
  const r = await talk(port, loginReq("Steve_01"));
  assert.equal(r.data.toString(), "WELCOME");
  const got = fake.logins[n]!;
  assert.ok(got.equals(loginReq("Steve_01")), "받은 바이트가 원본과 같아야 함");
  assert.equal(sh.stats().forwarded, 1);
  await sh.close();
});

test("PROXY protocol 을 켜면 진짜 접속자 IP 헤더가 앞에 붙는다", async () => {
  const { sh, port } = await startShield(fake.port, { proxyProtocol: true });
  const n = fake.logins.length;
  await talk(port, loginReq("Alex"));
  const got = fake.logins[n]!;
  assert.deepEqual([...got.subarray(0, 12)], [0x0d, 0x0a, 0x0d, 0x0a, 0x00, 0x0d, 0x0a, 0x51, 0x55, 0x49, 0x54, 0x0a]);
  assert.equal(got[12], 0x21);
  assert.deepEqual([...got.subarray(16, 20)], [127, 0, 0, 1]);
  await sh.close();
});

test("깨진 첫 패킷, 이상한 닉네임은 바로 끊는다", async () => {
  const { sh, port } = await startShield(fake.port);
  const junk = await talk(port, Buffer.from([0x05, 0x07, 0xff, 0xff, 0xff, 0xff]));
  assert.ok(junk.closed); assert.equal(junk.data.length, 0);
  const huge = await talk(port, Buffer.from([0xff, 0xff, 0xff, 0x7f]));
  assert.ok(huge.closed);
  const badName = await talk(port, loginReq("a b"));
  assert.ok(badName.closed);
  assert.ok(sh.stats().blocked.protocol >= 3);
  await sh.close();
});

test("등록되지 않은 주소로 로그인하면 이유를 보여주고 끊는다", async () => {
  const { sh, port } = await startShield(fake.port);
  const r = await talk(port, loginReq("Steve", "nobody.test"));
  assert.match(textOf(r.data), /등록되지 않은/);
  assert.equal(sh.stats().blocked.unknownHost, 1);
  await sh.close();
});

test("아무것도 안 보내고 붙잡고 있으면 시간 초과로 끊는다", async () => {
  const { sh, port } = await startShield(fake.port, { handshakeTimeoutMs: 300 });
  const r = await talk(port, Buffer.alloc(0), 1500);
  assert.ok(r.closed);
  assert.equal(sh.stats().blocked.timeout, 1);
  await sh.close();
});

test("한 IP 의 동시 연결 수를 넘으면 끊는다", async () => {
  const { sh, port } = await startShield(fake.port, { maxConnPerIp: 3, connBurst: 100, handshakeTimeoutMs: 3000 });
  const socks = await Promise.all(Array.from({ length: 6 }, () => new Promise<net.Socket>((r) => { const s = net.connect(port, "127.0.0.1", () => r(s)); s.on("error", () => undefined); })));
  await sleep(200);
  assert.equal(sh.stats().active, 3);
  assert.equal(sh.stats().blocked.perIp, 3);
  socks.forEach((s) => s.destroy());
  await sh.close();
});

test("핑 폭주는 속도 제한에 걸리고, 계속하면 IP 가 차단된다", async () => {
  const { sh, port } = await startShield(fake.port, { pingBurst: 3, pingPerSec: 0.01, connBurst: 1000, strikesToBan: 4 });
  for (let i = 0; i < 12; i++) await talk(port, Buffer.concat([statusReq(), pingReq()]), 300);
  const s = sh.stats();
  assert.ok(s.blocked.pingRate >= 4, `pingRate=${s.blocked.pingRate}`);
  assert.equal(s.banned, 1);
  assert.ok(s.blocked.banned >= 1, "차단 뒤 연결은 바로 끊겨야 함");
  await sh.close();
});

test("같은 닉네임·같은 IP 로그인 폭주를 막는다", async () => {
  const { sh, port } = await startShield(fake.port, { loginBurst: 2, loginPerSec: 0.01, connBurst: 1000, strikesToBan: 100 });
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await talk(port, loginReq(`Bot${i}`), 400));
  const kicked = results.filter((r) => r.data.length && !r.data.toString().includes("WELCOME"));
  assert.equal(kicked.length, 3);
  assert.match(textOf(kicked[0]!.data), /너무 많아요/);
  await sh.close();
});

test("공격 모드: 처음 보는 IP 는 한 번 끊기고, 잠시 뒤 다시 들어오면 통과한다", async () => {
  const { sh, port } = await startShield(fake.port, { attackCps: 5, connBurst: 1000, maxConnPerIp: 100, rejoinMinMs: 300, strikesToBan: 1000, loginBurst: 100 });
  // 봇 접속 폭주 흉내 (아무것도 안 보내는 연결 20개)
  const flood = await Promise.all(Array.from({ length: 20 }, () => talk(port, Buffer.alloc(0), 100)));
  void flood;
  assert.equal(sh.stats().attackMode, true);
  const first = await talk(port, loginReq("RealUser"));
  assert.match(textOf(first.data), /보안 확인/);
  const tooFast = await talk(port, loginReq("RealUser"));
  assert.match(textOf(tooFast.data), /보안 확인/, "너무 빨리 다시 들어오면(봇) 다시 확인");
  await sleep(450);
  const again = await talk(port, loginReq("RealUser"));
  assert.equal(again.data.toString(), "WELCOME");
  // 확인된 IP 는 이후 바로 통과
  const third = await talk(port, loginReq("RealUser"));
  assert.equal(third.data.toString(), "WELCOME");
  await sh.close();
});

test("공격 중 서버 목록 핑은 캐시만 써서 게임 서버를 건드리지 않는다", async () => {
  const { sh, port } = await startShield(fake.port, { attackCps: 5, connBurst: 1000, maxConnPerIp: 100, pingBurst: 1000, statusCacheMs: 1 });
  await talk(port, Buffer.concat([statusReq(), pingReq()])); // 캐시 채우기
  await Promise.all(Array.from({ length: 20 }, () => talk(port, Buffer.alloc(0), 100)));
  assert.equal(sh.stats().attackMode, true);
  const before = fake.statusHits;
  await Promise.all(Array.from({ length: 30 }, () => talk(port, Buffer.concat([statusReq(), pingReq()]))));
  assert.equal(fake.statusHits, before, "공격 중엔 게임 서버에 상태를 묻지 않아야 함");
  await sh.close();
});

test("게임 서버가 꺼져 있으면 목록엔 '꺼져 있어요', 로그인엔 이유를 보여준다", async () => {
  const dead = net.createServer(); await new Promise<void>((r) => dead.listen(0, "127.0.0.1", r));
  const deadPort = (dead.address() as AddressInfo).port; await new Promise((r) => dead.close(r));
  const { sh, port } = await startShield(deadPort, { backendTimeoutMs: 500 });
  const st = await talk(port, Buffer.concat([statusReq(), pingReq()]), 1500);
  assert.match(textOf(st.data), /꺼져 있어요/);
  const lg = await talk(port, loginReq("Steve"), 1500);
  assert.match(textOf(lg.data), /꺼져 있거나/);
  await sh.close();
});

// ── 게이트웨이 방식: 서버마다 포트 하나, 공격 모드도 포트마다, 차단은 보고 ──
async function gatewayShield(routes: Map<number, { host: string; port: number; proxy?: boolean }>, cfg: Partial<ShieldConfig> = {}) {
  const evs: { kind: string; localPort: number; ip?: string }[] = [];
  const sh = createShield({ perPortAttack: true, resolve: async (_h, { localPort }) => routes.get(localPort) ?? null, config: cfg, onEvent: (e) => evs.push(e) });
  const listen = async () => { const s = net.createServer(sh.handle); await new Promise<void>((r) => s.listen(0, "127.0.0.1", r)); return s; };
  const a = await listen(), b = await listen();
  const pa = (a.address() as AddressInfo).port, pb = (b.address() as AddressInfo).port;
  return { sh, evs, pa, pb, close: async () => { a.close(); b.close(); await sh.close(); } };
}

test("게이트웨이: 들어온 포트로 게임 서버를 고르고, 서버마다 PROXY 를 따로 붙인다", async () => {
  const routes = new Map<number, { host: string; port: number; proxy?: boolean }>();
  const g = await gatewayShield(routes);
  routes.set(g.pa, { host: "127.0.0.1", port: fake.port, proxy: true });
  routes.set(g.pb, { host: "127.0.0.1", port: fake.port, proxy: false });
  let n = fake.logins.length;
  await talk(g.pa, loginReq("Alex", "play.anything"));
  assert.equal(fake.logins[n]![12], 0x21, "PROXY 헤더가 붙어야 함");
  n = fake.logins.length;
  const r = await talk(g.pb, loginReq("Steve", "join.audest.kr"));
  assert.equal(r.data.toString(), "WELCOME");
  assert.ok(fake.logins[n]!.equals(loginReq("Steve", "join.audest.kr")), "PROXY 없이 원본 그대로");
  await g.close();
});

test("게이트웨이: 한 서버가 공격받아도 다른 서버의 손님은 바로 들어온다", async () => {
  const routes = new Map<number, { host: string; port: number }>();
  const g = await gatewayShield(routes, { attackCps: 5, connPerSec: 1000, connBurst: 1000, maxConnPerIp: 1000, loginBurst: 100, loginPerSec: 100, nameBurst: 100, namePerSec: 100 });
  routes.set(g.pa, { host: "127.0.0.1", port: fake.port });
  routes.set(g.pb, { host: "127.0.0.1", port: fake.port });
  // a 포트에 연결 폭주 → a 만 공격 모드
  await Promise.all(Array.from({ length: 12 }, () => talk(g.pa, Buffer.alloc(0), 150)));
  assert.ok(g.evs.some((e) => e.kind === "attack_start" && e.localPort === g.pa), "a 포트 공격 알림");
  const onA = await talk(g.pa, loginReq("NewOnA", "join.audest.kr"));
  assert.match(textOf(onA.data), /보안 확인/, "a 는 처음 보는 IP 를 한 번 확인");
  const onB = await talk(g.pb, loginReq("NewOnB", "join.audest.kr"));
  assert.equal(onB.data.toString(), "WELCOME", "b 는 그대로 통과");
  await g.close();
});

test("게이트웨이: 반복 위반으로 차단하면 보고한다", async () => {
  const routes = new Map<number, { host: string; port: number }>();
  const g = await gatewayShield(routes, { strikesToBan: 2 });
  routes.set(g.pa, { host: "127.0.0.1", port: fake.port });
  await talk(g.pa, Buffer.from([0x05, 0x07, 0xff, 0xff, 0xff, 0xff]));
  await talk(g.pa, Buffer.from([0x05, 0x07, 0xff, 0xff, 0xff, 0xff]));
  const ban = g.evs.find((e) => e.kind === "banned");
  assert.ok(ban, "차단 알림");
  assert.equal(ban!.ip, "127.0.0.1");
  assert.equal(ban!.localPort, g.pa);
  await g.close();
});
