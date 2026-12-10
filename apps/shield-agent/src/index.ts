// Audefend 에이전트 (외부 패키지 없음, Node 22+)
//
//   gateway  게이트웨이 VPS (Ubuntu 24.04): nftables 로 TCP/UDP 보호 + 집 서버로 넘기기 (WireGuard)
//            + 마인크래프트(자바) 포트는 이 안의 mc-shield 가 직접 받아 걸러서 넘긴다
//   web      집 서버: Cloudflare Tunnel 뒤의 웹 Shield 프록시 (고객별 IP · 나라 · 요청 수 규칙)
//
// 환경변수
//   SHIELD_CONTROL_URL   https://dash.audest.kr     (관리 서버)
//   SHIELD_TOKEN         ags_...                  (관리자 화면에서 게이트웨이를 만들 때 받은 토큰)
//   SHIELD_ORIGIN_IP     10.66.1.1                (게이트웨이: 이 게이트웨이 터널 너머 집 서버 주소. origin-setup.sh 가 알려 줌)
//   SHIELD_IFACE         eth0                     (게이트웨이: 바깥쪽 네트워크 장치, 비우면 자동)
//   SHIELD_LINK_MBPS     1000                     (게이트웨이: 회선 속도. 80% 를 넘으면 관리 서버에 알림)
//   SHIELD_MC            true                     (게이트웨이: 마인크래프트를 mc-shield 로 받기. false 면 그냥 넘김)
//   SHIELD_MASQUERADE    false                    (true 면 예전처럼 출발지를 바꿈 = 집 서버가 진짜 IP 를 못 봄. 비추천)
//   SHIELD_GEOIP_DIR     /etc/aude-shield/geoip   (나라별 IP 목록. 없거나 하루 지나면 자동으로 받음)
//   SHIELD_GEOIP_URL     https://www.ipdeny.com/ipblocks/data/aggregated/{cc}-aggregated.zone
//   SHIELD_WEB_PORT      8787                     (web: 듣는 포트)
//   SHIELD_DRY_RUN       true                     (nft 를 실제로 적용하지 않고 출력만)
import net from "node:net";
import { execFile } from "node:child_process";
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { buildRuleset, isMcLocal, type GatewayConfig, type BuildOptions } from "./nft";
import { startWebShield, type WebConfig } from "./web";
import { sampleStats } from "./stats";
import { createShield, type Backend } from "../../mc-shield/src/shield";

const exec = promisify(execFile);
const env = process.env;
const CONTROL = (env.SHIELD_CONTROL_URL ?? "").replace(/\/$/, "");
const TOKEN = env.SHIELD_TOKEN ?? "";
const DRY = env.SHIELD_DRY_RUN === "true";
const VERSION = "1.1.0";
const OPTS: BuildOptions = {
  origin: env.SHIELD_ORIGIN_IP || undefined,
  mcLocal: env.SHIELD_MC !== "false",
  masquerade: env.SHIELD_MASQUERADE === "true",
};
const LINK_MBPS = Number(env.SHIELD_LINK_MBPS ?? 0);
if (!CONTROL || !TOKEN) { console.error("SHIELD_CONTROL_URL 과 SHIELD_TOKEN 을 넣어 주세요."); process.exit(1); }

type Config = ({ role: "gateway" } & GatewayConfig) | ({ role: "web" } & WebConfig);
type Ev = { serverId?: string; kind: string; ip?: string; count?: number; detail?: unknown };
type Ban = { serverId?: string; ip: string; minutes: number; reason: string };

const events: Ev[] = [];
const bans: Ban[] = [];
export const pushEvent = (e: Ev) => { if (events.length < 1000) events.push(e); };
const pushBan = (b: Ban) => { if (bans.length < 1000) bans.push(b); };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${CONTROL}${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json", "user-agent": `aude-shield-agent/${VERSION}` },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`${path} ${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`);
  return (await r.json()) as T;
}

// ───────── gateway ─────────
let applied = "";
let current: Config | null = null;
const NFT_FILE = "/etc/aude-shield.nft";

// 나라별 IP 목록: 필요한 나라만, 하루에 한 번 새로 받는다
const GEO_DIR = env.SHIELD_GEOIP_DIR ?? "/etc/aude-shield/geoip";
const GEO_URL = env.SHIELD_GEOIP_URL ?? "https://www.ipdeny.com/ipblocks/data/aggregated/{cc}-aggregated.zone";
const GEO_MAX_AGE = 24 * 3600_000;
const CIDR = /^\d+\.\d+\.\d+\.\d+(\/\d+)?$/;

const geoFail = new Set<string>();
async function refreshGeo(cc: string, file: string) {
  const fresh = await stat(file).then((s) => Date.now() - s.mtimeMs < GEO_MAX_AGE).catch(() => false);
  if (fresh) return;
  try {
    const r = await fetch(GEO_URL.replace("{cc}", cc.toLowerCase()), { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(String(r.status));
    const list = (await r.text()).split(/\s+/).filter((x) => CIDR.test(x));
    if (!list.length) throw new Error("빈 목록");
    await mkdir(GEO_DIR, { recursive: true });
    await writeFile(file, list.join("\n") + "\n");
    geoFail.delete(cc);
  } catch (e) {
    if (!existsSync(file)) geoFail.add(cc);
    console.error(`[shield] ${cc} IP 목록 받기 실패 (있던 파일을 씀):`, e instanceof Error ? e.message : e);
  }
}

async function geoip(): Promise<Record<string, string[]>> {
  const want = new Set<string>();
  if (current?.role === "gateway") for (const s of current.services) for (const c of [...s.blockCountries, ...s.allowCountries]) want.add(c.toUpperCase());
  const out: Record<string, string[]> = {};
  for (const cc of want) {
    if (!/^[A-Z]{2}$/.test(cc)) continue;
    const f = `${GEO_DIR}/${cc}.txt`;
    if (!DRY) await refreshGeo(cc, f);
    if (existsSync(f)) out[cc] = (await readFile(f, "utf8")).split(/\s+/).filter((x) => CIDR.test(x));
  }
  return out;
}

/** 이 게이트웨이에서 다른 프로그램(sshd 등)이 듣고 있는 TCP 포트. mc-shield 가 연 포트는 뺀다 */
async function localTcpPorts(): Promise<number[]> {
  const ports = new Set<number>();
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    const text = await readFile(f, "utf8").catch(() => "");
    for (const line of text.split("\n").slice(1)) {
      const c = line.trim().split(/\s+/);
      if (c[3] !== "0A") continue; // LISTEN
      const port = parseInt(c[1]?.split(":").pop() ?? "", 16);
      if (port && !mcListeners.has(port)) ports.add(port);
    }
  }
  return [...ports].sort((a, b) => a - b);
}

let geoDay = 0;
let localSig = "";
const warned = new Set<number>();
async function applyGateway(cfg: GatewayConfig & { version: string }) {
  syncMc(cfg);
  const localTcp = await localTcpPorts();
  // 시스템 포트(SSH 22 등)를 이 게이트웨이가 직접 쓰고 있으면 넘기지 않는다 (관리 접속이 끊기지 않게)
  for (const s of cfg.services) for (const p of s.ports) {
    if (s.profile === "ssh" && !s.serverId && localTcp.includes(p.publicPort) && !warned.has(p.publicPort)) {
      warned.add(p.publicPort);
      console.warn(`[shield] 이 게이트웨이가 ${p.publicPort} 번을 직접 쓰고 있어서 집 서버로 넘기지 않아요. 관리용 SSH 를 2222 로 옮기려면 gateway-setup.sh 를 다시 실행하세요.`);
      pushEvent({ kind: "port_conflict", detail: { port: p.publicPort } });
    }
  }
  // 나라 목록이 새로 받아졌을 수 있으니 하루에 한 번은 다시 쓴다
  const day = Math.floor(Date.now() / GEO_MAX_AGE);
  const sig = localTcp.join(",");
  if (cfg.version === applied && day === geoDay && sig === localSig) return;
  localSig = sig;
  const text = buildRuleset(cfg, await geoip(), { ...OPTS, localTcp });
  if (DRY) { console.log(text); applied = cfg.version; geoDay = day; return; }
  await writeFile(NFT_FILE, text);
  await exec("nft", ["-c", "-f", NFT_FILE]); // 먼저 검사
  await exec("nft", ["-f", NFT_FILE]);
  applied = cfg.version; geoDay = day;
  console.log(`[shield] 정책 적용 ${cfg.version} · 서비스 ${cfg.services.length}개`);
}

// ───────── 게이트웨이 mc-shield: 마인크래프트(자바) 포트마다 받아서 걸러 넘긴다 ─────────
type McRoute = Backend & { serverId: string };
let mcRoutes = new Map<number, McRoute>();
const mcListeners = new Map<number, net.Server>();
const mc = createShield({
  perPortAttack: true,
  resolve: async (_host, { localPort }) => mcRoutes.get(localPort) ?? null,
  log: (m) => console.log(`[mc] ${m}`),
  onEvent: (e) => {
    const serverId = mcRoutes.get(e.localPort)?.serverId;
    if (e.kind === "banned" && e.ip) {
      // 커널에서도 막아 다른 포트로도 못 오게
      if (!DRY) void exec("nft", ["add", "element", "inet", "aude_shield", "ban", `{ ${e.ip} timeout ${e.minutes ?? 10}m }`]).catch(() => undefined);
      pushBan({ serverId, ip: e.ip, minutes: e.minutes ?? 10, reason: e.reason ?? "마인크래프트 접속 규칙 위반" });
      pushEvent({ serverId, kind: "banned", ip: e.ip, detail: { minutes: e.minutes, via: "mc-shield" } });
    } else if (e.kind === "attack_start") {
      pushEvent({ serverId, kind: "flood", count: e.cps ?? 1, detail: { via: "mc-shield" } });
    }
  },
});

function syncMc(cfg: GatewayConfig) {
  if (!OPTS.mcLocal) return;
  const next = new Map<number, McRoute>();
  for (const s of cfg.services) for (const p of s.ports) {
    if (!isMcLocal(p, OPTS) || s.private) continue;
    const host = OPTS.origin || p.target;
    next.set(p.publicPort, { host, port: p.targetPort, proxy: !!s.mcProxy, serverId: s.serverId });
  }
  mcRoutes = next;
  if (DRY) return;
  for (const [port, srv] of mcListeners) if (!next.has(port)) { srv.close(); mcListeners.delete(port); }
  for (const port of next.keys()) {
    if (mcListeners.has(port)) continue;
    const srv = net.createServer(mc.handle);
    srv.on("error", (e) => { console.error(`[mc] ${port} 열기 실패:`, e.message); mcListeners.delete(port); });
    srv.listen(port, "0.0.0.0");
    mcListeners.set(port, srv);
  }
}

/** 한도를 넘은 IP 를 모아 자동 차단 */
async function collectOffenders() {
  if (DRY || current?.role !== "gateway") return;
  for (const [i, s] of current.services.entries()) {
    const set = `s${i}_over`;
    const out = await exec("nft", ["-j", "list", "set", "inet", "aude_shield", set]).catch(() => null);
    if (!out) continue;
    const ips = [...out.stdout.matchAll(/"(\d+\.\d+\.\d+\.\d+)"/g)].map((m) => m[1]!);
    if (!ips.length) continue;
    await exec("nft", ["flush", "set", "inet", "aude_shield", set]).catch(() => undefined);
    for (const ip of new Set(ips)) {
      pushEvent({ serverId: s.serverId, kind: "rate_limited", ip });
      if (s.autoBan) {
        await exec("nft", ["add", "element", "inet", "aude_shield", "ban", `{ ${ip} timeout ${s.autoBanMinutes}m }`]).catch(() => undefined);
        pushBan({ serverId: s.serverId, ip, minutes: s.autoBanMinutes, reason: "연결 한도를 계속 넘었어요" });
        pushEvent({ serverId: s.serverId, kind: "banned", ip, detail: { minutes: s.autoBanMinutes } });
      }
    }
  }
}

/** WireGuard 마지막 핸드셰이크가 몇 초 전인지 (집 서버와 터널이 살아 있나). 터널이 없으면 null */
async function wgAge(): Promise<number | null> {
  if (DRY) return null;
  const out = await exec("wg", ["show", "all", "latest-handshakes"]).catch(() => null);
  if (!out) return null;
  const ts = out.stdout.split("\n").map((l) => Number(l.trim().split(/\s+/)[2] ?? 0)).filter((n) => n > 0);
  return ts.length ? Math.max(0, Math.round(Date.now() / 1000 - Math.max(...ts))) : null;
}

async function banCount() {
  if (DRY) return 0;
  const out = await exec("nft", ["-j", "list", "set", "inet", "aude_shield", "ban"]).catch(() => null);
  return out ? (out.stdout.match(/"\d+\.\d+\.\d+\.\d+"/g) ?? []).length : 0;
}

// ───────── 반복 ─────────
let web: ReturnType<typeof startWebShield> | null = null;

async function tick() {
  try {
    const cfg = await call<Config & { version: string }>("/api/shield/agent/config");
    current = cfg;
    if (cfg.role === "gateway") await applyGateway(cfg);
    else {
      web ??= startWebShield(Number(env.SHIELD_WEB_PORT ?? 8787), pushEvent, pushBan);
      web.update(cfg);
    }
  } catch (e) { console.error("[shield] 설정 받기 실패:", e instanceof Error ? e.message : e); }
}

let lastSaturated = 0;
async function report() {
  try {
    await collectOffenders();
    const gw = current?.role === "gateway";
    const stats = {
      ...(await sampleStats(env.SHIELD_IFACE)), bans: await banCount(), linkMbps: LINK_MBPS || undefined,
      ...(gw ? { wgAgeSec: await wgAge(), mcPorts: mcListeners.size, geoFail: [...geoFail] } : {}),
    };
    // 회선이 80% 넘게 차면 알린다 (1분에 한 번). 이보다 큰 공격은 VPS 회사의 방어가 막아야 한다
    if (LINK_MBPS && stats.bpsIn > LINK_MBPS * 1e6 * 0.8 && Date.now() - lastSaturated > 60_000) {
      lastSaturated = Date.now();
      pushEvent({ kind: "link_saturated", count: Math.round(stats.bpsIn / 1e6), detail: { mbps: Math.round(stats.bpsIn / 1e6), link: LINK_MBPS } });
    }
    const ev = events.splice(0, events.length), bn = bans.splice(0, bans.length);
    await call("/api/shield/agent/report", { version: VERSION, stats, events: ev, bans: bn });
  } catch (e) { console.error("[shield] 보고 실패:", e instanceof Error ? e.message : e); }
}

console.log(`[shield] Audefend 에이전트 ${VERSION} 시작 → ${CONTROL}${OPTS.origin ? ` · 원본 ${OPTS.origin}` : ""}`);
await tick();
setInterval(() => void tick(), 15_000);
setInterval(() => void report(), 15_000);
