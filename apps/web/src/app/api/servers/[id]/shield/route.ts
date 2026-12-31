import { z } from "zod";
import { db, t, eq, and, isNotNull } from "@aude/db";
import { serverShield, ensurePolicy, updateSettings, validCidr } from "@aude/core/shield";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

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
  }));
  const settings = await updateSettings(id, b);
  await logActivity({ serverId: id, userId: a.user.id, action: "shield.settings", meta: b });
  return { settings };
});

/** IP 차단 · 허용 추가 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "settings");
  // from: 주소를 몰라도 되는 허용. me = 지금 이 컴퓨터, servers = 내가 가진 Audest 서버들
  const raw = (await req.clone().json().catch(() => ({}))) as { from?: unknown };
  if (raw.from === "me" || raw.from === "servers") {
    const ips = raw.from === "me" ? [await clientIp()]
      : (await db.selectDistinct({ ip: t.nodes.publicIp }).from(t.servers).innerJoin(t.nodes, eq(t.nodes.id, t.servers.nodeId)).where(and(eq(t.servers.ownerId, a.server.ownerId), isNotNull(t.nodes.publicIp)))).map((x) => x.ip!);
    const ok = ips.filter((x) => validCidr(x) && !x.includes(":"));
    if (!ok.length) throw bad(raw.from === "me" ? "이 컴퓨터의 IP를 알 수 없어요. 직접 적어 주세요." : "허용할 서버가 없어요.");
    const have = new Set((await db.select({ c: t.shieldIpRules.cidr }).from(t.shieldIpRules).where(and(eq(t.shieldIpRules.serverId, id), eq(t.shieldIpRules.action, "allow")))).map((x) => x.c));
    const add = ok.filter((x) => !have.has(x));
    if (add.length) await db.insert(t.shieldIpRules).values(add.map((cidr) => ({ serverId: id, cidr, action: "allow" as const, reason: raw.from === "me" ? "내 컴퓨터" : "내 Audest 서버", source: "manual" as const })));
    await logActivity({ serverId: id, userId: a.user.id, action: "shield.allow", meta: { from: raw.from } });
    return { added: add.length };
  }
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
