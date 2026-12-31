import { z } from "zod";
import { db, t, eq, desc, gt, sql } from "@aude/db";
import { createGateway, gatewayOnline, emergency, validCidr } from "@aude/core/shield";
import { syncEdgeDns, migrateSubdomains, edgeHost } from "@aude/core/shieldEdge";
import { runDoctor, moveWebToTunnel } from "@aude/core/shieldDoctor";
import { cloudflareStatus, applyBaseline, setUnderAttack, syncTunnel, zones } from "@aude/core/cloudflareShield";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, bad } from "@/lib/http";

/** 관리자: 게이트웨이 · Cloudflare · 최근 공격 · 차단 목록 */
export const GET = route(async (req) => {
  await requireAdminArea("nodes");
  // ?doctor=1: 방어가 실제로 작동하는지 점검 (공개 DNS 조회 등으로 몇 초 걸림)
  if (req.nextUrl.searchParams.get("doctor")) return { checks: await runDoctor() };
  const gws = await db.select().from(t.shieldGateways).orderBy(t.shieldGateways.createdAt);
  const since = new Date(Date.now() - 86_400_000);
  const events = await db.select().from(t.shieldEvents).orderBy(desc(t.shieldEvents.createdAt)).limit(100);
  const [blocked] = await db.select({ n: sql<number>`coalesce(sum(${t.shieldEvents.count}),0)::int` }).from(t.shieldEvents).where(gt(t.shieldEvents.createdAt, since));
  const bans = await db.select().from(t.shieldIpRules).where(sql`${t.shieldIpRules.action} = 'block' and (${t.shieldIpRules.expiresAt} is null or ${t.shieldIpRules.expiresAt} > now())`).orderBy(desc(t.shieldIpRules.createdAt)).limit(200);
  const modes = await db.select({ mode: t.shieldPolicies.mode, n: sql<number>`count(*)::int` }).from(t.shieldPolicies).groupBy(t.shieldPolicies.mode);
  return {
    gateways: gws.map((g) => ({ id: g.id, name: g.name, region: g.region, publicIp: g.publicIp, role: g.role, enabled: g.enabled, online: gatewayOnline(g), lastSeenAt: g.lastSeenAt, stats: g.stats })),
    cloudflare: await cloudflareStatus(), emergency: await emergency(),
    edge: { host: edgeHost(), ips: gws.filter((g) => g.role === "gateway" && gatewayOnline(g)).map((g) => g.publicIp) },
    blocked24h: blocked?.n ?? 0, events, bans, modes,
  };
});

const A = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createGateway"), name: z.string().min(1).max(60), publicIp: z.string().max(64), region: z.string().max(40).optional(), role: z.enum(["gateway", "web"]).default("gateway") }),
  z.object({ action: z.literal("toggleGateway"), id: z.string(), enabled: z.boolean() }),
  z.object({ action: z.literal("deleteGateway"), id: z.string() }),
  z.object({ action: z.literal("emergency"), on: z.boolean() }),
  z.object({ action: z.literal("baseline") }),
  z.object({ action: z.literal("tunnel") }),
  z.object({ action: z.literal("edge") }),
  z.object({ action: z.literal("tunnelDns") }),
  z.object({ action: z.literal("migrate") }),
  z.object({ action: z.literal("unban"), ruleId: z.string() }),
  z.object({ action: z.literal("globalBlock"), cidr: z.string().max(64), minutes: z.number().int().min(1).max(525600).optional(), reason: z.string().max(200).optional() }),
]);

export const POST = route(async (req) => {
  const u = await requireAdminArea("nodes");
  const b = await body(req, A);
  await logActivity({ userId: u.id, action: `shield.admin.${b.action}` });
  switch (b.action) {
    case "createGateway": { const r = await createGateway(b); return { gateway: r.gateway, token: r.token }; }
    case "toggleGateway": await db.update(t.shieldGateways).set({ enabled: b.enabled }).where(eq(t.shieldGateways.id, b.id)); await syncEdgeDns().catch(() => null); return { ok: true };
    case "deleteGateway":
      await db.update(t.shieldPolicies).set({ gatewayId: null }).where(eq(t.shieldPolicies.gatewayId, b.id));
      await db.delete(t.shieldGateways).where(eq(t.shieldGateways.id, b.id));
      await syncEdgeDns().catch(() => null);
      return { ok: true };
    case "emergency": {
      // 모든 서비스 공격 모드 + Cloudflare Under Attack
      await db.insert(t.discordConfig).values({ key: "shield.emergency", value: b.on ? "on" : "off" }).onConflictDoUpdate({ target: t.discordConfig.key, set: { value: b.on ? "on" : "off" } });
      const errs: string[] = [];
      if (process.env.CF_API_TOKEN) for (const z of zones()) await setUnderAttack(z.id, b.on).catch((e) => errs.push(`${z.base}: ${e instanceof Error ? e.message : e}`));
      await db.insert(t.shieldEvents).values({ kind: b.on ? "attack_start" : "attack_end", detail: { emergency: true, by: u.id } });
      return { ok: true, errors: errs };
    }
    case "baseline": {
      if (!process.env.CF_API_TOKEN) throw bad("CF_API_TOKEN 이 없어요.");
      const errs: string[] = [];
      for (const z of zones()) await applyBaseline(z.id).catch((e) => errs.push(`${z.base}: ${e instanceof Error ? e.message : e}`));
      return { ok: errs.length === 0, errors: errs };
    }
    case "tunnel": try { return await syncTunnel(); } catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
    case "edge": {
      // 엣지 DNS 를 지금 맞추고, 예전 주소들을 엣지 · 터널로 옮긴다
      if (!process.env.CF_API_TOKEN) throw bad("CF_API_TOKEN 이 없어요.");
      try { const r = await syncEdgeDns(); const moved = await migrateSubdomains(200); return { edge: r, moved }; }
      catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
    }
    case "tunnelDns": {
      // 우리 웹 주소를 Tunnel 로 (집 IP 숨김). 먼저 Tunnel 경로를 맞춰 끊김이 없게
      try { await syncTunnel(); return { moved: await moveWebToTunnel() }; }
      catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
    }
    case "migrate":
      try { return { moved: await migrateSubdomains(500) }; } catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
    case "unban": await db.delete(t.shieldIpRules).where(eq(t.shieldIpRules.id, b.ruleId)); return { ok: true };
    case "globalBlock":
      if (!validCidr(b.cidr.trim())) throw bad("IP 주소나 대역(예: 1.2.3.4, 1.2.3.0/24) 형식이 아니에요.");
      await db.insert(t.shieldIpRules).values({ serverId: null, cidr: b.cidr.trim(), action: "block", reason: b.reason ?? "관리자 차단", source: "manual", expiresAt: b.minutes ? new Date(Date.now() + b.minutes * 60_000) : null });
      return { ok: true };
  }
});
