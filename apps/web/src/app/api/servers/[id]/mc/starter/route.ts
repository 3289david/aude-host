import { z } from "zod";
import { STARTERS, STARTER_SETS, installStarters, installedStarters, removeStarter } from "@aude/core/mcStarter";
import { gameVersionOf } from "@aude/core/mcExtras";
import { modrinth } from "@aude/core/minecraft";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

export const maxDuration = 120;
let icons: { at: number; v: Record<string, string | null> } | null = null;

/** 초보자용 추천 플러그인 목록 · 묶음 · 이미 깔린 것 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "plugins");
  if (a.server.category !== "MINECRAFT") throw bad("마인크래프트 서버만 쓸 수 있어요.");
  if (!icons || Date.now() - icons.at > 86_400_000) { const v = await modrinth.icons(STARTERS.map((x) => x.slug)).catch(() => ({})); if (Object.keys(v).length) icons = { at: Date.now(), v }; }
  const [installed, version] = await Promise.all([installedStarters(a.server), gameVersionOf(a.server)]);
  return { version, installed, sets: STARTER_SETS, items: STARTERS.filter((x) => !x.hidden).map(({ slug, name, why }) => ({ slug, name, why, usedBy: STARTERS.filter((y) => y.needs?.includes(slug)).map((y) => y.slug), icon: icons?.v[slug] ?? null })) };
});

/** 설치 + (서버가 켜지면) 한국어 · 권한 자동 세팅 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "plugins");
  if (a.server.category !== "MINECRAFT") throw bad("마인크래프트 서버만 쓸 수 있어요.");
  const b = await body(req, z.object({ slugs: z.array(z.string().max(40)).min(1).max(20), version: z.string().regex(/^\d+\.\d+(\.\d+)?$/).optional() }));
  const results = await installStarters(a.server, b.slugs, b.version);
  await logActivity({ serverId: id, userId: a.user.id, action: "plugin.install_recommended", meta: { ok: results.filter((r) => r.ok).map((r) => r.slug), failed: results.filter((r) => !r.ok).map((r) => r.slug) } });
  return { results };
});

/** 끄면 삭제 */
export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "plugins");
  if (a.server.category !== "MINECRAFT") throw bad("마인크래프트 서버만 쓸 수 있어요.");
  const b = await body(req, z.object({ slug: z.string().max(40) }));
  const removed = await removeStarter(a.server, b.slug);
  await logActivity({ serverId: id, userId: a.user.id, action: "plugin.remove_recommended", meta: { removed } });
  return { removed };
});
