// 마인크래프트 L7 방어 프록시 본체.
// 클라이언트 ─▶ [mc-shield] ─▶ 게임 서버
//  - 첫 패킷부터 프로토콜을 검사해 가짜/깨진 접속을 끊는다
//  - 서버 목록 핑(상태 요청)은 실드가 캐시로 직접 답해서 핑 폭주가 게임 서버에 닿지 않는다
//  - IP 별 동시 접속·접속 속도·핑·로그인 속도를 제한하고, 반복 위반 IP 는 잠시 차단한다
//  - 접속이 비정상적으로 몰리면 "공격 모드"로 바뀌어, 처음 보는 IP 는 한 번 끊고 재접속해야 들어올 수 있다
//  - 통과한 접속만 게임 서버로 이어 주고(선택: PROXY protocol v2 로 진짜 IP 전달), 이후엔 데이터를 그대로 넘긴다
import net from "node:net";
import {
  NeedMore, ProtocolError, readFrame, parseHandshake, parseLoginStart, statusResponse, pong,
  loginDisconnect, handshakePacket, packet, proxyV2, type Handshake,
} from "./protocol";
import { RateLimiter, ExpiringSet, Strikes, RateMeter } from "./limits";

/** proxy: 이 게임 서버에 PROXY v2 헤더를 붙일지 (없으면 설정값) */
export type Backend = { host: string; port: number; proxy?: boolean };
/** 접속 주소 → 게임 서버. ctx.localPort = 접속이 들어온 실드 포트 (게이트웨이에선 서버마다 포트가 따로) */
export type Resolver = (hostname: string, ctx: { localPort: number; handshakePort: number }) => Promise<Backend | null>;
/** 차단 · 공격 모드 알림 (게이트웨이 에이전트가 관리 서버로 보고) */
export type ShieldEvent = { kind: "banned" | "attack_start" | "attack_end"; ip?: string; localPort: number; minutes?: number; reason?: string; cps?: number };

export type ShieldConfig = {
  maxConnections: number;          // 실드 전체 동시 연결 상한
  maxConnPerIp: number;            // IP 당 동시 연결
  connBurst: number; connPerSec: number;       // IP 당 새 연결 속도
  pingBurst: number; pingPerSec: number;       // IP 당 서버 목록 핑 속도
  loginBurst: number; loginPerSec: number;     // IP 당 로그인 시도 속도
  nameBurst: number; namePerSec: number;       // 닉네임 당 로그인 시도 속도
  handshakeTimeoutMs: number;      // 첫 패킷~로그인 시작까지 허용 시간
  strikesToBan: number; strikeWindowMs: number; banMs: number;
  attackCps: number;               // 초당 새 연결이 이 값을 넘으면 공격 모드
  attackHoldMs: number;            // 공격 모드 유지 시간 (마지막 초과 이후)
  rejoinMinMs: number; rejoinMaxMs: number;    // 공격 모드 재접속 확인 창
  verifiedMs: number;              // 확인된 IP 를 기억하는 시간
  statusCacheMs: number;           // 서버 목록 응답 캐시
  backendTimeoutMs: number;
  proxyProtocol: boolean;          // 게임 서버로 PROXY v2 헤더 전달
  messages: { unknownHost: string; rateLimited: string; verify: string; backendDown: string; offlineMotd: string };
};

export const DEFAULT_CONFIG: ShieldConfig = {
  maxConnections: 20000,
  maxConnPerIp: 6,
  connBurst: 12, connPerSec: 3,
  pingBurst: 6, pingPerSec: 1,
  loginBurst: 4, loginPerSec: 0.25,
  nameBurst: 3, namePerSec: 0.1,
  handshakeTimeoutMs: 5000,
  strikesToBan: 5, strikeWindowMs: 60_000, banMs: 10 * 60_000,
  attackCps: 150, attackHoldMs: 60_000,
  rejoinMinMs: 1500, rejoinMaxMs: 60_000,
  verifiedMs: 6 * 3600_000,
  statusCacheMs: 5000,
  backendTimeoutMs: 4000,
  proxyProtocol: false,
  messages: {
    unknownHost: "등록되지 않은 서버 주소예요.",
    rateLimited: "접속 시도가 너무 많아요. 잠시 후 다시 접속해 주세요.",
    verify: "보안 확인 중이에요. 3초 뒤에 다시 접속해 주세요.",
    backendDown: "서버가 꺼져 있거나 응답하지 않아요.",
    offlineMotd: "서버가 꺼져 있어요",
  },
};

type Reason = "banned" | "full" | "perIp" | "connRate" | "pingRate" | "loginRate" | "nameRate" | "protocol" | "timeout" | "verify" | "unknownHost" | "backendDown";

export type ShieldStats = {
  connections: number; active: number; forwarded: number; statusServed: number; statusFromCache: number;
  blocked: Record<Reason, number>; banned: number; attackMode: boolean; cps: number;
};

const normIp = (ip: string | undefined) => (ip ?? "0.0.0.0").replace(/^::ffff:/, "");

export function createShield(opts: { resolve: Resolver; config?: Partial<ShieldConfig>; log?: (msg: string) => void; onEvent?: (e: ShieldEvent) => void; perPortAttack?: boolean }) {
  const cfg: ShieldConfig = { ...DEFAULT_CONFIG, ...opts.config, messages: { ...DEFAULT_CONFIG.messages, ...opts.config?.messages } };
  const log = opts.log ?? (() => undefined);

  const conn = new RateLimiter(cfg.connBurst, cfg.connPerSec);
  const ping = new RateLimiter(cfg.pingBurst, cfg.pingPerSec);
  const login = new RateLimiter(cfg.loginBurst, cfg.loginPerSec);
  const names = new RateLimiter(cfg.nameBurst, cfg.namePerSec);
  const bans = new ExpiringSet();
  const verified = new ExpiringSet();
  const strikes = new Strikes(cfg.strikesToBan, cfg.strikeWindowMs);
  // 공격 모드는 포트(=서버)마다 따로 (perPortAttack). 아니면 실드 전체가 하나
  const meters = new Map<string, RateMeter>();
  const attackUntil = new Map<string, number>();
  const keyOf = (localPort: number) => (opts.perPortAttack ? String(localPort) : "all");
  const meterOf = (k: string) => { let m = meters.get(k); if (!m) { m = new RateMeter(); meters.set(k, m); } return m; };
  const emit = (e: ShieldEvent) => { try { opts.onEvent?.(e); } catch { /* 보고 실패는 무시 */ } };
  const pendingRejoin = new Map<string, number>();
  const perIp = new Map<string, number>();
  const statusCache = new Map<string, { json: string; at: number }>();
  const statusInflight = new Map<string, Promise<string | null>>();
  let active = 0;
  const open = new Set<net.Socket>();
  const track = (x: net.Socket) => { open.add(x); x.once("close", () => open.delete(x)); };

  const stats: ShieldStats = {
    connections: 0, active: 0, forwarded: 0, statusServed: 0, statusFromCache: 0,
    blocked: { banned: 0, full: 0, perIp: 0, connRate: 0, pingRate: 0, loginRate: 0, nameRate: 0, protocol: 0, timeout: 0, verify: 0, unknownHost: 0, backendDown: 0 },
    banned: 0, attackMode: false, cps: 0,
  };

  const attackMode = (k: string, now = Date.now()) => now < (attackUntil.get(k) ?? 0);
  const anyAttack = (now = Date.now()) => [...attackUntil.values()].some((u) => now < u);

  /** 위반 기록. 반복되면 차단 */
  const strike = (ip: string, why: Reason, localPort = 0) => {
    stats.blocked[why]++;
    if (strikes.hit(ip)) {
      bans.add(ip, cfg.banMs); log(`[ban] ${ip} (${why})`);
      emit({ kind: "banned", ip, localPort, minutes: Math.round(cfg.banMs / 60_000), reason: `마인크래프트 접속 규칙 위반 (${why})` });
    }
  };

  /** 게임 서버에서 서버 목록 응답(JSON)을 받아온다. 같은 서버 요청은 하나로 합친다 */
  const fetchStatus = (b: Backend, hs: Handshake): Promise<string | null> => {
    const key = `${b.host}:${b.port}`;
    const running = statusInflight.get(key);
    if (running) return running;
    const p = new Promise<string | null>((resolve) => {
      const s = net.connect({ host: b.host, port: b.port });
      let buf = Buffer.alloc(0);
      const done = (v: string | null) => { s.destroy(); resolve(v); };
      s.setTimeout(cfg.backendTimeoutMs, () => done(null));
      s.on("error", () => done(null));
      s.on("connect", () => { s.write(Buffer.concat([handshakePacket(hs.protocol, hs.address, hs.port, 1), packet(0x00)])); });
      s.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        try {
          const f = readFrame(buf, 1 << 18);
          if (f.id !== 0x00) return done(null);
          // 상태 응답 = VarInt 길이 + JSON 문자열
          let off = 0, n = 0, shift = 0, byte = 0;
          do { byte = f.body[off++]!; n |= (byte & 0x7f) << shift; shift += 7; } while (byte & 0x80 && off < 5);
          done(f.body.toString("utf8", off, off + n));
        } catch (e) { if (!(e instanceof NeedMore)) done(null); }
      });
    }).finally(() => statusInflight.delete(key));
    statusInflight.set(key, p);
    return p;
  };

  const offlineStatus = (protocol: number, text: string) => JSON.stringify({
    version: { name: "Audefend", protocol }, players: { max: 0, online: 0 }, description: { text },
  });

  const getStatus = async (b: Backend | null, hs: Handshake, k: string): Promise<string> => {
    if (!b) return offlineStatus(hs.protocol, cfg.messages.unknownHost);
    const key = `${b.host}:${b.port}`;
    const hit = statusCache.get(key);
    const now = Date.now();
    // 공격 중에는 오래된 캐시라도 쓴다 (게임 서버 보호)
    if (hit && (now - hit.at < cfg.statusCacheMs || attackMode(k, now))) { stats.statusFromCache++; return hit.json; }
    const json = await fetchStatus(b, hs);
    if (json) { statusCache.set(key, { json, at: Date.now() }); return json; }
    return hit?.json ?? offlineStatus(hs.protocol, cfg.messages.offlineMotd);
  };

  const handle = (sock: net.Socket) => {
    track(sock);
    const ip = normIp(sock.remoteAddress);
    const localPort = sock.localPort ?? 0;
    const k = keyOf(localPort);
    const now = Date.now();
    stats.connections++;
    const meter = meterOf(k);
    meter.mark(now);
    const cps = meter.perSecond(now);
    if (cps > cfg.attackCps) {
      if (!attackMode(k, now)) { log(`[attack] ${k} 공격 모드 시작 (${cps} conn/s)`); emit({ kind: "attack_start", localPort, cps }); }
      attackUntil.set(k, now + cfg.attackHoldMs);
    }

    const kill = (why: Reason, counts = true) => { if (counts) strike(ip, why, localPort); else stats.blocked[why]++; sock.destroy(); };
    if (bans.has(ip)) { stats.blocked.banned++; sock.destroy(); return; }
    if (active >= cfg.maxConnections) { stats.blocked.full++; sock.destroy(); return; }
    if ((perIp.get(ip) ?? 0) >= cfg.maxConnPerIp) return kill("perIp");
    if (!conn.take(ip, now)) return kill("connRate");

    active++; stats.active = active;
    perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
    let released = false;
    const release = () => {
      if (released) return; released = true;
      active--; stats.active = active;
      const n = (perIp.get(ip) ?? 1) - 1;
      if (n <= 0) perIp.delete(ip); else perIp.set(ip, n);
    };
    sock.on("close", release);
    sock.on("error", () => undefined);
    sock.setNoDelay(true);
    sock.setTimeout(cfg.handshakeTimeoutMs, () => kill("timeout"));

    let buf = Buffer.alloc(0);
    let hs: Handshake | null = null;
    let stage: "handshake" | "status" | "ping" | "loginStart" | "login" | "busy" = "handshake";
    let backend: Backend | null = null;
    let raw: Buffer[] = [];

    const sayBye = (text: string, why: Reason, counts = false) => {
      if (counts) strike(ip, why, localPort); else stats.blocked[why]++;
      sock.end(loginDisconnect(text));
    };

    const forward = (b: Backend) => {
      stage = "busy";
      sock.pause();
      const up = net.connect({ host: b.host, port: b.port });
      track(up);
      up.setNoDelay(true);
      up.setTimeout(cfg.backendTimeoutMs, () => { up.destroy(); if (!sock.destroyed) sayBye(cfg.messages.backendDown, "backendDown"); });
      up.on("error", () => { if (!sock.destroyed && stage === "busy") sayBye(cfg.messages.backendDown, "backendDown"); });
      up.on("connect", () => {
        up.setTimeout(0); sock.setTimeout(0);
        if (b.proxy ?? cfg.proxyProtocol) up.write(proxyV2({ ip, port: sock.remotePort ?? 0 }, { ip: normIp(up.remoteAddress), port: b.port }));
        up.write(Buffer.concat([...raw, buf]));
        raw = []; buf = Buffer.alloc(0);
        stats.forwarded++;
        stage = "login";
        sock.removeAllListeners("data");
        sock.pipe(up); up.pipe(sock);
        sock.resume();
        up.on("close", () => sock.destroy());
        sock.on("close", () => up.destroy());
      });
    };

    const onLogin = (name: string) => {
      const t = Date.now();
      if (!backend) return sayBye(cfg.messages.unknownHost, "unknownHost");
      // 공격 모드: 처음 보는 IP 는 한 번 끊고, 사람처럼 잠시 뒤 다시 들어오면 통과.
      // (이 확인으로 끊길 때는 로그인 횟수를 깎지 않는다 — 진짜 사용자가 재접속하다 막히지 않게)
      if (attackMode(k, t) && !verified.has(ip, t)) {
        const first = pendingRejoin.get(ip);
        const ok = first !== undefined && t - first >= cfg.rejoinMinMs && t - first <= cfg.rejoinMaxMs;
        if (!ok) { pendingRejoin.set(ip, t); return sayBye(cfg.messages.verify, "verify"); }
        pendingRejoin.delete(ip);
      }
      if (!login.take(ip, t)) return sayBye(cfg.messages.rateLimited, "loginRate", true);
      if (!names.take(name.toLowerCase(), t)) return sayBye(cfg.messages.rateLimited, "nameRate", true);
      verified.add(ip, cfg.verifiedMs, t);
      forward(backend);
    };

    const pump = async () => {
      while (buf.length && (stage === "handshake" || stage === "status" || stage === "ping" || stage === "loginStart")) {
        if (stage === "handshake" && buf[0] === 0xfe) { stats.blocked.protocol++; sock.destroy(); return; } // 아주 옛날 클라이언트 핑
        let f;
        try {
          f = readFrame(buf, stage === "handshake" ? 300 : 2048);
        } catch (e) {
          if (e instanceof NeedMore) { if (buf.length > 4096) kill("protocol"); return; }
          return kill("protocol");
        }
        buf = buf.subarray(f.raw.length);
        try {
          if (stage === "handshake") {
            hs = parseHandshake(f.id, f.body);
            raw.push(Buffer.from(f.raw));
            stage = "busy"; sock.pause();
            backend = await opts.resolve(hs.host, { localPort, handshakePort: hs.port }).catch(() => null);
            if (sock.destroyed) return;
            sock.resume();
            if (hs.nextState === 1) {
              if (!ping.take(ip)) return kill("pingRate");
              stage = "status";
            } else {
              stage = "loginStart";
            }
          } else if (stage === "status") {
            if (f.id !== 0x00 || f.body.length !== 0) return kill("protocol");
            stage = "busy";
            const json = await getStatus(backend, hs!, k);
            if (sock.destroyed) return;
            stats.statusServed++;
            sock.write(statusResponse(json));
            stage = "ping";
          } else if (stage === "ping") {
            if (f.id !== 0x01 || f.body.length !== 8) return kill("protocol");
            stage = "busy";
            sock.end(pong(f.body));
            return;
          } else if (stage === "loginStart") {
            const { name } = parseLoginStart(f.id, f.body);
            raw.push(Buffer.from(f.raw));
            stage = "busy";
            onLogin(name);
            return;
          }
        } catch (e) {
          if (e instanceof ProtocolError || e instanceof NeedMore) return kill("protocol");
          throw e;
        }
      }
    };

    sock.on("data", (d) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      if (buf.length > 1 << 16) return kill("protocol");
      void pump().catch(() => kill("protocol"));
    });
  };
  const server = net.createServer(handle);
  server.on("error", (e) => log(`[server] ${String(e)}`));

  const sweep = setInterval(() => {
    const now = Date.now();
    conn.sweep(now); ping.sweep(now); login.sweep(now); names.sweep(now);
    bans.sweep(now); verified.sweep(now); strikes.sweep(now);
    for (const [k, t] of pendingRejoin) if (now - t > cfg.rejoinMaxMs) pendingRejoin.delete(k);
    for (const [k, v] of statusCache) if (now - v.at > 10 * 60_000) statusCache.delete(k);
    // 끝난 공격 모드 알리기 · 지우기
    for (const [k, u] of attackUntil) if (u <= now) { attackUntil.delete(k); meters.delete(k); emit({ kind: "attack_end", localPort: Number(k) || 0 }); }
  }, 30_000);
  sweep.unref();

  return {
    server,
    config: cfg,
    /** 다른 포트에서 받은 연결도 같은 규칙으로 (게이트웨이: 서버마다 포트 하나씩) */
    handle,
    stats(): ShieldStats { return { ...stats, blocked: { ...stats.blocked }, banned: bans.size, attackMode: anyAttack(), cps: [...meters.values()].reduce((a, m) => a + m.perSecond(), 0) }; },
    ban(ip: string, ms = cfg.banMs) { bans.add(normIp(ip), ms); },
    unban(ip: string) { bans.delete(normIp(ip)); },
    close() { clearInterval(sweep); for (const x of open) x.destroy(); return new Promise<void>((r) => server.close(() => r())); },
  };
}

export type Shield = ReturnType<typeof createShield>;
