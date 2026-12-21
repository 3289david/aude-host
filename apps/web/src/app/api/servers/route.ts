import { workspaceServerIds, workspaceTarget } from "@aude/core/workspaces";
import { workspaces, wsForNew } from "@/lib/ws";
import { z } from "zod";
import { db, t, eq, and, ne, inArray, desc, count } from "@aude/db";
import { provisionServer } from "@aude/core/provisioning";
import { route, requireVerifiedUser, requireUser, body, bad, forbidden } from "@/lib/http";

/** ?ws=1 이면 지금 워크스페이스의 것만. 개인용에는 나에게 따로 공유된 서버도 보인다 */
export const GET = route(async (req) => {
  const u = await requireUser(), now = req.nextUrl.searchParams.get("ws") ? (await workspaces(u.id)).now : null;
  const memberOf = await db.select({ id: t.serverMembers.serverId }).from(t.serverMembers).where(eq(t.serverMembers.userId, u.id));
  // 내가 멤버인 서버 + 내 워크스페이스의 서버
  const ids = [...new Set([...memberOf.map((m) => m.id), ...(await workspaceServerIds(u.id))])];
  if (ids.length === 0) return [];
  const rows = await db.query.servers.findMany({
    where: and(inArray(t.servers.id, ids), ne(t.servers.status, "DELETED")),
    with: { plan: true, egg: true, node: true },
    orderBy: desc(t.servers.createdAt),
  });
  // 목록에서 바로 복사할 주소: 연결된 첫 주소(도메인)
  const doms = rows.length ? await db.select({ serverId: t.domains.serverId, hostname: t.domains.hostname }).from(t.domains).where(inArray(t.domains.serverId, rows.map((r) => r.id))) : [];
  const addr = new Map<string, string>();
  for (const d of doms) if (!addr.has(d.serverId)) addr.set(d.serverId, d.hostname);
  return rows.filter((s) => !now || (now.personal ? !s.workspaceId : s.workspaceId === now.id)).map((s) => ({
    address: addr.get(s.id) ?? null,
    id: s.id, name: s.name, status: s.status, category: s.category, backend: s.backend, expiresAt: s.expiresAt, poolId: s.poolId, workspaceId: s.workspaceId,
    plan: { name: s.plan.name, isFree: s.plan.isFree, memoryMb: s.plan.memoryMb, diskMb: s.plan.diskMb, cpuPercent: s.plan.cpuPercent },
    egg: s.egg ? { name: s.egg.name, variant: s.egg.variant } : null,
    node: s.node ? { name: s.node.name, location: s.node.location } : null,
    owner: s.ownerId === u.id,
  }));
});

/** 무료 서버는 마크 1개, 또는 봇 · 앱 · 웹사이트 · DB 같은 작은 서버 2개 중 하나 */
const SMALL_FREE = 2;

/** 무료 서버 생성 (유료는 /api/orders) */
export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const b = await body(req, z.object({ planId: z.string(), name: z.string().min(1).max(60), eggId: z.string().optional(), presetId: z.string().optional() }));
  const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, b.planId) });
  if (!plan || !plan.active) throw bad("플랜을 찾을 수 없어요.");
  if (!plan.isFree) throw bad("유료 플랜은 주문으로 생성해요.");
  // 무료 서버는 이메일 + 휴대폰 인증을 모두 마쳐야 한다 (한 사람이 여러 계정으로 받는 것 방지)
  if (!u.phoneVerifiedAt && process.env.DEMO_MODE !== "true") throw forbidden("무료 서버는 휴대폰 인증 후 만들 수 있어요.");
  const mine = await db.select({ category: t.servers.category }).from(t.servers).innerJoin(t.plans, eq(t.plans.id, t.servers.planId))
    .where(and(eq(t.servers.ownerId, u.id), eq(t.plans.isFree, true), ne(t.servers.status, "DELETED")));
  const mc = mine.filter((x) => x.category === "MINECRAFT").length, small = mine.length - mc;
  if (plan.category === "MINECRAFT" ? mc > 0 || small > 0 : mc > 0 || small >= SMALL_FREE)
    throw bad(mc > 0 ? "무료로는 마크 서버 1개, 또는 작은 서버 2개 중 하나만 쓸 수 있어요. 지금은 마크 서버를 쓰고 있어요."
      : plan.category === "MINECRAFT" ? "무료로는 마크 서버 1개, 또는 작은 서버 2개 중 하나만 쓸 수 있어요. 지금은 작은 서버를 쓰고 있어요."
      : `무료 작은 서버는 ${SMALL_FREE}개까지 만들 수 있어요.`);
  if (b.eggId) {
    const egg = await db.query.eggs.findFirst({ where: eq(t.eggs.id, b.eggId) });
    if (!egg || !egg.enabled || egg.category !== plan.category) throw bad("이 플랜에서 쓸 수 없는 템플릿이에요.");
  }
  const s = await provisionServer({ userId: u.id, planId: plan.id, name: b.name, eggId: b.eggId, presetId: b.presetId, workspaceId: await workspaceTarget(await wsForNew(u.id), u) });
  if (b.presetId) await db.update(t.communityPresets).set({ uses: (await db.query.communityPresets.findFirst({ where: eq(t.communityPresets.id, b.presetId) }))!.uses + 1 }).where(eq(t.communityPresets.id, b.presetId));
  return { id: s.id };
});
