// 무료 서버 만들기: 웹 주문 화면 · AI 채팅 · 디스코드가 같이 쓴다.
// 무료 서버는 마크 1개, 또는 봇 · 앱 · 웹사이트 · DB 같은 작은 서버 2개 중 하나
import { assertOn } from "./switches";
import { assertLaunched } from "./launch";
import { db, t, eq, and, ne } from "@aude/db";
import { provisionServer } from "./provisioning";

export const SMALL_FREE = 2;
type User = { id: string; phoneVerifiedAt: Date | null; emailVerifiedAt: Date | null };

/** 지금 쓰는 무료 서버 수 */
export async function freeUsage(userId: string) {
  const mine = await db.select({ category: t.servers.category }).from(t.servers).innerJoin(t.plans, eq(t.plans.id, t.servers.planId))
    .where(and(eq(t.servers.ownerId, userId), eq(t.plans.isFree, true), ne(t.servers.status, "DELETED")));
  const mc = mine.filter((x) => x.category === "MINECRAFT").length;
  return { mc, small: mine.length - mc };
}

export async function createFreeServer(u: User, b: { planId: string; name: string; eggId?: string; presetId?: string }, workspaceId: string | null) {
  await assertOn("free");
  await assertLaunched(u.id);
  const plan = await db.query.plans.findFirst({ where: eq(t.plans.id, b.planId) });
  if (!plan || !plan.active) throw new Error("플랜을 찾을 수 없어요.");
  if (!plan.isFree) throw new Error("유료 플랜은 주문으로 생성해요.");
  if (!u.emailVerifiedAt && process.env.DEMO_MODE !== "true") throw new Error("이메일 인증이 필요해요.");
  // 무료 서버는 이메일 + 휴대폰 인증을 모두 마쳐야 한다 (한 사람이 여러 계정으로 받는 것 방지)
  if (!u.phoneVerifiedAt && process.env.DEMO_MODE !== "true") throw new Error("무료 서버는 휴대폰 인증 후 만들 수 있어요.");
  const { mc, small } = await freeUsage(u.id);
  if (plan.category === "MINECRAFT" ? mc > 0 || small > 0 : mc > 0 || small >= SMALL_FREE)
    throw new Error(mc > 0 ? "무료로는 마크 서버 1개, 또는 작은 서버 2개 중 하나만 쓸 수 있어요. 지금은 마크 서버를 쓰고 있어요."
      : plan.category === "MINECRAFT" ? "무료로는 마크 서버 1개, 또는 작은 서버 2개 중 하나만 쓸 수 있어요. 지금은 작은 서버를 쓰고 있어요."
      : `무료 작은 서버는 ${SMALL_FREE}개까지 만들 수 있어요.`);
  if (b.eggId) {
    const egg = await db.query.eggs.findFirst({ where: eq(t.eggs.id, b.eggId) });
    if (!egg || !egg.enabled || egg.category !== plan.category) throw new Error("이 플랜에서 쓸 수 없는 템플릿이에요.");
  }
  const s = await provisionServer({ userId: u.id, planId: plan.id, name: b.name, eggId: b.eggId, presetId: b.presetId, workspaceId });
  if (b.presetId) {
    const p = await db.query.communityPresets.findFirst({ where: eq(t.communityPresets.id, b.presetId) });
    if (p) await db.update(t.communityPresets).set({ uses: p.uses + 1 }).where(eq(t.communityPresets.id, b.presetId));
  }
  return s;
}
