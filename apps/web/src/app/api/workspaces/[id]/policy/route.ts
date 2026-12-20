import { z } from "zod";
import { setPolicy } from "@aude/core/workspaces";
import { route, requireUser, body, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 보안 정책: IP 허용 목록 · 2단계 인증 필수 · SSO 필수 · 세션 정책 */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ ipAllowlist: z.array(z.string().max(60)).max(50).optional(), require2fa: z.boolean().optional(), ssoEnforced: z.boolean().optional(), sessionMaxHours: z.number().int().nullable().optional(), sessionIdleMinutes: z.number().int().nullable().optional(), securityAlerts: z.boolean().optional() }));
  try { await setPolicy(id, u, b, await clientIp()); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
  return { ok: true };
});
