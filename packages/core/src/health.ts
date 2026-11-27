// 헬스체크: 서버를 직접 확인 (켜져 있는지 + 포트 응답) → 가동률 기록 + 응답 없으면 자동 재시작
import net from "node:net";
import { db, t, eq } from "@aude/db";
import { ops, type ServerRow } from "./serverOps";
import { logActivity } from "./activity";
import { serverEndpoint } from "./domains";

export async function tcpPing(host: string, port: number, timeoutMs = 5000): Promise<number> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port });
    const timer = setTimeout(() => { sock.destroy(); reject(new Error("timeout")); }, timeoutMs);
    sock.once("connect", () => { clearTimeout(timer); sock.end(); resolve(Date.now() - started); });
    sock.once("error", (e) => { clearTimeout(timer); reject(e); });
  });
}

const FAIL_THRESHOLD = 3;
/** 포트를 열고 기다리는 종류. 봇처럼 포트가 없는 서버는 켜져 있는지만 본다 */
const LISTENS = new Set(["MINECRAFT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE"]);
const endpoints = new Map<string, { at: number; ep: { ip: string; port: number } | null }>();

async function endpoint(s: ServerRow) {
  const c = endpoints.get(s.id);
  if (c && Date.now() - c.at < 10 * 60_000) return c.ep;
  const ep = await serverEndpoint(s).then((e) => (e.port ? e : null)).catch(() => null);
  endpoints.set(s.id, { at: Date.now(), ep });
  return ep;
}

/**
 * 1분마다 이 서버를 직접 확인한다. `state` 는 방금 읽은 서버 상태 (running / offline …).
 * 결과는 상태 페이지 가동률(uptime_checks)로 쌓이고, 켜져 있는데 응답이 없으면 실패로 센다.
 */
export async function checkServer(server: ServerRow, state: string) {
  if (server.status !== "ACTIVE" || server.maintenance) return;
  const running = state === "running";
  let responds = running;
  let latency: number | null = null;
  if (running && server.backend === "PTERODACTYL" && LISTENS.has(server.category)) {
    const ep = await endpoint(server);
    if (ep) latency = await tcpPing(ep.ip, ep.port).catch(() => null);
    responds = !ep || latency !== null;
  }
  const ok = running && responds;
  await db.insert(t.uptimeChecks).values({ serverId: server.id, ok, latencyMs: latency });

  // 꺼져 있는 건 크래시 감지가 맡는다. 여기서는 "켜져 있는데 응답이 없는" 경우만 센다
  const fails = running && !responds ? server.healthFailCount + 1 : 0;
  await db.update(t.servers).set({ lastHealthAt: new Date(), lastHealthOk: ok, healthFailCount: fails }).where(eq(t.servers.id, server.id));
  if (fails === FAIL_THRESHOLD) {
    await logActivity({ serverId: server.id, action: "health.down" });
    if (server.healthcheckAutoRestart) {
      await ops.power(server, "restart").catch(() => undefined);
      await logActivity({ serverId: server.id, action: "health.auto_restart" });
    }
  }
  if (fails === 0 && server.healthFailCount >= FAIL_THRESHOLD) await logActivity({ serverId: server.id, action: "health.recovered" });
}
