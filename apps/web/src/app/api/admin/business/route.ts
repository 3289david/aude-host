import { z } from "zod";
import { db, t, eq, desc, gt, sql } from "@aude/db";
import { audit } from "@aude/core/workspaces";
import { route, requireAdminArea, body } from "@/lib/http";

/** 관리자: 기업 문의 · 워크스페이스 요금제 · 로그인 통계 */
export const GET = route(async () => {
  await requireAdminArea("users");
  const week = new Date(Date.now() - 7 * 86400_000);
  const [inquiries, workspaces, methods, users, sessions] = await Promise.all([
    db.select().from(t.businessInquiries).orderBy(desc(t.businessInquiries.createdAt)).limit(100),
    db.select({ id: t.workspaces.id, name: t.workspaces.name, plan: t.workspaces.plan, owner: t.users.email, createdAt: t.workspaces.createdAt, members: sql<number>`(select count(*)::int from workspace_members m where m.workspace_id = ${t.workspaces.id})`, apps: sql<number>`(select count(*)::int from identity_apps a where a.workspace_id = ${t.workspaces.id})` })
      .from(t.workspaces).innerJoin(t.users, eq(t.users.id, t.workspaces.ownerId)).orderBy(desc(t.workspaces.createdAt)).limit(300),
    db.select({ method: t.loginEvents.method, n: sql<number>`count(*)::int` }).from(t.loginEvents).where(gt(t.loginEvents.createdAt, week)).groupBy(t.loginEvents.method).orderBy(sql`count(*) desc`),
    db.select({ total: sql<number>`count(*)::int`, week: sql<number>`count(*) filter (where ${t.users.createdAt} > now() - interval '7 days')::int` }).from(t.users),
    db.select({ day: sql<number>`count(distinct ${t.sessions.userId})::int` }).from(t.sessions).where(gt(t.sessions.lastSeenAt, new Date(Date.now() - 86400_000))),
  ]);
  return { inquiries, workspaces, login: { methods, total: users[0]?.total ?? 0, week: users[0]?.week ?? 0, today: sessions[0]?.day ?? 0 } };
});
export const PATCH = route(async (req) => {
  const a = await requireAdminArea("users");
  const b = await body(req, z.union([z.object({ workspaceId: z.string(), plan: z.enum(["TEAM", "ENTERPRISE"]) }), z.object({ inquiryId: z.string() })]));
  if ("inquiryId" in b) await db.update(t.businessInquiries).set({ handledAt: new Date() }).where(eq(t.businessInquiries.id, b.inquiryId));
  else { await db.update(t.workspaces).set({ plan: b.plan, trialEndsAt: null }).where(eq(t.workspaces.id, b.workspaceId)); await audit(b.workspaceId, a.id, "plan.changed", { meta: { plan: b.plan } }); }
  return { ok: true };
});
