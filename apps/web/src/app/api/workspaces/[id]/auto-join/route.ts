import { z } from "zod";
import { setAutoJoin } from "@aude/core/enterprise";
import { route, requireUser, body, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 회사 도메인 자동 가입 켜기 · 끄기 */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ enabled: z.boolean() }));
  try { await setAutoJoin(id, u, b.enabled, await clientIp()); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
  return { ok: true };
});
