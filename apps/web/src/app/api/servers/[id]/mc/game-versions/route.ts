import { route, requireServer } from "@/lib/http";

// 마인크래프트 정식 버전 목록 (Modrinth 태그, 6시간 캐시). 드롭다운에 쓴다
let cache: { at: number; list: string[] } | null = null;

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireServer(id, "plugins");
  if (!cache || Date.now() - cache.at > 6 * 3_600_000) {
    const res = await fetch("https://api.modrinth.com/v2/tag/game_version", { headers: { "User-Agent": "aude-host/1.0" }, signal: AbortSignal.timeout(8000) });
    const all = (await res.json()) as { version: string; version_type: string }[];
    cache = { at: Date.now(), list: all.filter((v) => v.version_type === "release").map((v) => v.version) };
  }
  return { versions: cache.list.slice(0, 40) };
});
