// 접속 주소(호스트 이름) → 실제 게임 서버 주소
// 1) MC_SHIELD_ROUTES 의 고정 경로  2) DB 의 도메인 목록 (서브도메인/내 도메인) → 서버 → 노드 IP:포트
import type { Backend, Resolver } from "./shield";

type Cached = { b: Backend | null; until: number };

export function staticRoutes(json: string | undefined): Map<string, Backend> {
  const m = new Map<string, Backend>();
  if (!json?.trim()) return m;
  const obj = JSON.parse(json) as Record<string, string>;
  for (const [host, target] of Object.entries(obj)) {
    const i = target.lastIndexOf(":");
    if (i < 0) throw new Error(`MC_SHIELD_ROUTES 형식 오류: ${host}`);
    m.set(host.toLowerCase(), { host: target.slice(0, i), port: Number(target.slice(i + 1)) });
  }
  return m;
}

/** 조회 결과를 잠시 기억한다 (있음 60초, 없음 15초). 같은 이름 동시 조회는 하나로 합친다 */
export function cachedResolver(lookup: Resolver, okMs = 60_000, missMs = 15_000): Resolver {
  const cache = new Map<string, Cached>();
  const inflight = new Map<string, Promise<Backend | null>>();
  setInterval(() => { const now = Date.now(); for (const [k, v] of cache) if (v.until < now) cache.delete(k); }, 60_000).unref();
  return async (host, ctx) => {
    const hit = cache.get(host);
    if (hit && hit.until > Date.now()) return hit.b;
    let p = inflight.get(host);
    if (!p) {
      p = lookup(host, ctx).catch(() => null).finally(() => inflight.delete(host));
      inflight.set(host, p);
    }
    const b = await p;
    cache.set(host, { b, until: Date.now() + (b ? okMs : missMs) });
    return b;
  };
}

/** DB 조회: 도메인 → 마인크래프트 서버(실행 중) → 노드 IP 와 포트 */
export async function dbLookup(host: string): Promise<Backend | null> {
  const { db, t, eq } = await import("@aude/db");
  const { serverEndpoint } = await import("@aude/core/domains");
  const d = await db.query.domains.findFirst({ where: eq(t.domains.hostname, host) });
  if (!d) return null;
  const server = await db.query.servers.findFirst({ where: eq(t.servers.id, d.serverId) });
  if (!server || server.category !== "MINECRAFT" || server.status === "DELETED") return null;
  const ep = await serverEndpoint(server);
  return ep.port ? { host: ep.ip, port: ep.port } : null;
}

export function buildResolver(routesJson: string | undefined, useDb: boolean): Resolver {
  const routes = staticRoutes(routesJson);
  const lookup: Resolver = async (host) => routes.get(host) ?? (useDb ? dbLookup(host) : null);
  return cachedResolver(lookup);
}
