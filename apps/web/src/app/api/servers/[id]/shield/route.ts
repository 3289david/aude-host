import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { serverShield, ensurePolicy, updateSettings, validCidr } from "@aude/core/shield";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "view");
  return serverShield(a.server);
});

const CC = z.string().regex(/^[A-Z]{2}$/);
/** 보호 설정 바꾸기 (한도 · 자동 차단은 우리가 정해서 고객은 못 바꾼다) */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  await ensurePolicy(a.server);
  const b = await body(req, z.object({
    blockCountries: z.array(CC).max(250).optional(),
    allowCountries: z.array(CC).max(250).optional(),
    underAttack: z.boolean().optional(),
    autoAttack: z.boolean().optional(),
  }));
  const settings = await updateSettings(id, b);
  await logActivity({ serverId: id, userId: a.user.id, action: "shield.settings", meta: b });
  return { settings };
});

/** IP 차단 · 허용 추가 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  const b = await body(req, z.object({ cidr: z.string().max(64), action: z.enum(["block", "allow"]), minutes: z.number().int().min(1).max(525600).optional(), reason: z.string().max(200).optional() }));
  if (!validCidr(b.cidr.trim())) throw bad("IP 주소나 대역(예: 1.2.3.4, 1.2.3.0/24) 형식이 아니에요.");
  const [r] = await db.insert(t.shieldIpRules).values({ serverId: id, cidr: b.cidr.trim(), action: b.action, reason: b.reason ?? null, source: "manual", expiresAt: b.minutes ? new Date(Date.now() + b.minutes * 60_000) : null }).returning();
  await logActivity({ serverId: id, userId: a.user.id, action: `shield.${b.action}`, meta: { cidr: b.cidr } });
  return r;
});

export const DELETE = route<{ id: string }>(async (req, { id }) => {
  await requireServer(id, "settings");
  const b = await body(req, z.object({ ruleId: z.string() }));
  await db.delete(t.shieldIpRules).where(and(eq(t.shieldIpRules.id, b.ruleId), eq(t.shieldIpRules.serverId, id)));
  return { ok: true };
});
