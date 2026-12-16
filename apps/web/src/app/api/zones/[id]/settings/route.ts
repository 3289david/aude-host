import { z } from "zod";
import { zoneSettings, setSetting, setAiBots, setBotFight, setUnderAttack, purgeCache, SETTING_KEYS } from "@aude/core/zones";
import { setDnssec } from "@aude/core/domainCare";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

export const GET = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); return wrap(() => zoneSettings(id, u)); });

/** 설정 하나 바꾸기 · 봇 막기 · DNSSEC · 공격 대응 모드 · 캐시 비우기 */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  await rateLimit(`zone-set:${u.id}`, 120, 600);
  const b = await body(req, z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("setting"), key: z.enum(SETTING_KEYS as unknown as [string, ...string[]]), value: z.union([z.string().max(20), z.number()]) }),
    z.object({ kind: z.literal("botFight"), on: z.boolean() }),
    z.object({ kind: z.literal("aiBots"), on: z.boolean() }),
    z.object({ kind: z.literal("dnssec"), on: z.boolean() }),
    z.object({ kind: z.literal("underAttack"), on: z.boolean() }),
    z.object({ kind: z.literal("purge"), files: z.array(z.string().url()).max(30).optional() }),
  ]));
  return wrap(async () => {
    if (b.kind === "setting") return setSetting(id, u, b.key as never, b.value);
    if (b.kind === "botFight") return setBotFight(id, u, b.on);
    if (b.kind === "aiBots") return setAiBots(id, u, b.on);
    if (b.kind === "dnssec") return setDnssec(id, u, b.on);
    if (b.kind === "underAttack") return setUnderAttack(id, u, b.on);
    return purgeCache(id, u, b.files);
  });
});
