// Aude Shield 에이전트 (외부 패키지 없음, Node 22+)
//
//   gateway  게이트웨이 VPS (Ubuntu 24.04): nftables 로 TCP/UDP 보호 + 집 서버로 넘기기 (WireGuard)
//   web      집 서버: Cloudflare Tunnel 뒤의 웹 Shield 프록시 (고객별 IP · 나라 · 요청 수 규칙)
//
// 환경변수
//   SHIELD_CONTROL_URL   https://audest.me        (관리 서버)
//   SHIELD_TOKEN         ags_...                  (관리자 화면에서 게이트웨이를 만들 때 받은 토큰)
//   SHIELD_ROLE          gateway | web            (관리 서버가 알려 주는 역할을 따른다. 비우면 그대로)
//   SHIELD_IFACE         eth0                     (게이트웨이: 바깥쪽 네트워크 장치, 비우면 자동)
//   SHIELD_GEOIP_DIR     /etc/aude-shield/geoip   (게이트웨이: 나라별 IP 목록 KR.txt 등. 나라 차단에 씀)
//   SHIELD_WEB_PORT      8787                     (web: 듣는 포트)
//   SHIELD_DRY_RUN       true                     (nft 를 실제로 적용하지 않고 출력만)
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import { buildRuleset, type GatewayConfig } from "./nft";
import { startWebShield, type WebConfig } from "./web";
import { sampleStats } from "./stats";

const exec = promisify(execFile);
const env = process.env;
const CONTROL = (env.SHIELD_CONTROL_URL ?? "").replace(/\/$/, "");
const TOKEN = env.SHIELD_TOKEN ?? "";
const DRY = env.SHIELD_DRY_RUN === "true";
const VERSION = "1.0.0";
if (!CONTROL || !TOKEN) { console.error("SHIELD_CONTROL_URL 과 SHIELD_TOKEN 을 넣어 주세요."); process.exit(1); }

type Config = ({ role: "gateway" } & GatewayConfig) | ({ role: "web" } & WebConfig);
type Ev = { serverId?: string; kind: string; ip?: string; count?: number; detail?: unknown };
type Ban = { serverId?: string; ip: string; minutes: number; reason: string };

const events: Ev[] = [];
const bans: Ban[] = [];
export const pushEvent = (e: Ev) => { if (events.length < 1000) events.push(e); };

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

async function geoip(): Promise<Record<string, string[]>> {
  const dir = env.SHIELD_GEOIP_DIR ?? "/etc/aude-shield/geoip";
  const want = new Set<string>();
  if (current?.role === "gateway") for (const s of current.services) for (const c of [...s.blockCountries, ...s.allowCountries]) want.add(c.toUpperCase());
  const out: Record<string, string[]> = {};
  for (const cc of want) {
    const f = `${dir}/${cc}.txt`;
    if (existsSync(f)) out[cc] = (await readFile(f, "utf8")).split(/\s+/).filter((x) => /^\d+\.\d+\.\d+\.\d+(\/\d+)?$/.test(x));
  }
  return out;
}

async function applyGateway(cfg: GatewayConfig & { version: string }) {
  if (cfg.version === applied) return;
  const text = buildRuleset(cfg, await geoip());
  if (DRY) { console.log(text); applied = cfg.version; return; }
  await writeFile(NFT_FILE, text);
  await exec("nft", ["-c", "-f", NFT_FILE]); // 먼저 검사
  await exec("nft", ["-f", NFT_FILE]);
  applied = cfg.version;
  console.log(`[shield] 정책 적용 ${cfg.version} · 서비스 ${cfg.services.length}개`);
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
        bans.push({ serverId: s.serverId, ip, minutes: s.autoBanMinutes, reason: "연결 한도를 계속 넘었어요" });
        pushEvent({ serverId: s.serverId, kind: "banned", ip, detail: { minutes: s.autoBanMinutes } });
      }
    }
  }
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
      web ??= startWebShield(Number(env.SHIELD_WEB_PORT ?? 8787), pushEvent);
      web.update(cfg);
    }
  } catch (e) { console.error("[shield] 설정 받기 실패:", e instanceof Error ? e.message : e); }
}

async function report() {
  try {
    await collectOffenders();
    const stats = { ...(await sampleStats(env.SHIELD_IFACE)), bans: await banCount() };
    const ev = events.splice(0, events.length), bn = bans.splice(0, bans.length);
    await call("/api/shield/agent/report", { version: VERSION, stats, events: ev, bans: bn });
  } catch (e) { console.error("[shield] 보고 실패:", e instanceof Error ? e.message : e); }
}

console.log(`[shield] Aude Shield 에이전트 ${VERSION} 시작 → ${CONTROL}`);
await tick();
setInterval(() => void tick(), 15_000);
setInterval(() => void report(), 15_000);
