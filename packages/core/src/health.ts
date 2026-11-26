// 헬스체크 (TCP / HTTP) + 실패 시 자동 재시작
import net from "node:net";
import { db, t, eq } from "@aude/db";
import { ops, type ServerRow } from "./serverOps";
import { logActivity } from "./activity";

export async function tcpPing(host: string, port: number, timeoutMs = 5000): Promise<number> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host, port });
    const timer = setTimeout(() => { sock.destroy(); reject(new Error("timeout")); }, timeoutMs);
    sock.once("connect", () => { clearTimeout(timer); sock.end(); resolve(Date.now() - started); });
    sock.once("error", (e) => { clearTimeout(timer); reject(e); });
  });
}

export async function httpPing(url: string, timeoutMs = 8000): Promise<number> {
  const started = Date.now();
  const res = await fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
  if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
  return Date.now() - started;
}

const FAIL_THRESHOLD = 3;

export async function runHealthcheck(server: ServerRow) {
  if (!server.healthcheckType || !server.healthcheckTarget || server.status !== "ACTIVE" || server.maintenance) return;
  let ok = false;
  let latency: number | null = null;
  try {
    if (server.healthcheckType === "HTTP") {
      if (!/^https?:\/\//.test(server.healthcheckTarget)) throw new Error("invalid url");
      latency = await httpPing(server.healthcheckTarget);
    } else {
      const [host, portS] = server.healthcheckTarget.split(":");
      latency = await tcpPing(host!, Number(portS));
    }
    ok = true;
  } catch {
    ok = false;
  }
  await db.insert(t.uptimeChecks).values({ serverId: server.id, ok, latencyMs: latency });
  const fails = ok ? 0 : server.healthFailCount + 1;
  await db.update(t.servers).set({ lastHealthAt: new Date(), lastHealthOk: ok, healthFailCount: fails }).where(eq(t.servers.id, server.id));
  if (!ok && fails === FAIL_THRESHOLD) {
    await logActivity({ serverId: server.id, action: "health.down", meta: { target: server.healthcheckTarget } });
    if (server.healthcheckAutoRestart) {
      await ops.power(server, "restart").catch(() => undefined);
      await logActivity({ serverId: server.id, action: "health.auto_restart" });
    }
  }
  if (ok && server.healthFailCount >= FAIL_THRESHOLD) await logActivity({ serverId: server.id, action: "health.recovered" });
}
