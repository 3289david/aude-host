import { z } from "zod";
import { db, t, eq, desc, ne, and, inArray } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, notFound } from "@/lib/http";

export const GET = route<{ uid: string }>(async (_req, { uid }) => {
  await requireAdminArea("users");
  const u = await db.query.users.findFirst({ where: eq(t.users.id, uid) });
  if (!u) throw notFound();
  const { passwordHash: _p, totpSecret: _t, githubToken: _g, ...safe } = u;
  const servers = await db.select({ id: t.servers.id, name: t.servers.name, status: t.servers.status }).from(t.servers).where(eq(t.servers.ownerId, uid));
  const orders = await db.select().from(t.orders).where(eq(t.orders.userId, uid)).orderBy(desc(t.orders.createdAt)).limit(30);
  const points = await db.select().from(t.pointLogs).where(eq(t.pointLogs.userId, uid)).orderBy(desc(t.pointLogs.createdAt)).limit(50);
  const logins = await db.select().from(t.loginEvents).where(eq(t.loginEvents.userId, uid)).orderBy(desc(t.loginEvents.createdAt)).limit(30);
  const ips = [...new Set(logins.map((l) => l.ip))];
  const fps = [...new Set(logins.map((l) => l.fingerprint).filter(Boolean))] as string[];
  const altIds = new Set<string>();
  if (ips.length) for (const r of await db.selectDistinct({ id: t.loginEvents.userId }).from(t.loginEvents).where(and(inArray(t.loginEvents.ip, ips), ne(t.loginEvents.userId, uid)))) altIds.add(r.id);
  if (fps.length) for (const r of await db.selectDistinct({ id: t.loginEvents.userId }).from(t.loginEvents).where(and(inArray(t.loginEvents.fingerprint, fps), ne(t.loginEvents.userId, uid)))) altIds.add(r.id);
  const alts = altIds.size ? await db.select({ id: t.users.id, email: t.users.email, banned: t.users.banned }).from(t.users).where(inArray(t.users.id, [...altIds])) : [];
  return { user: { ...safe, hasPassword: !!u.passwordHash }, servers, orders, points, logins, alts };
});

const S = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ban"), reason: z.string().max(300) }),
  z.object({ action: z.literal("unban") }),
  z.object({ action: z.literal("message"), title: z.string().max(100), body: z.string().max(3000) }),
  z.object({ action: z.literal("grant"), kind: z.enum(["SERVER_DAYS", "EXTRA_RESOURCE"]), payload: z.record(z.union([z.string(), z.number()])), reason: z.string().min(2).max(300) }),
  z.object({ action: z.literal("setRole"), role: z.enum(["USER", "ADMIN"]) }),
  z.object({ action: z.literal("verifyEmail") }),
]);

export const POST = route<{ uid: string }>(async (req, { uid }) => {
  const admin = await requireAdminArea("users");
  const b = await body(req, S);
  switch (b.action) {
    case "ban": await db.update(t.users).set({ banned: true, banReason: b.reason }).where(eq(t.users.id, uid)); await db.delete(t.sessions).where(eq(t.sessions.userId, uid)); break;
    case "unban": await db.update(t.users).set({ banned: false, banReason: null }).where(eq(t.users.id, uid)); break;
    case "message": await db.insert(t.userMessages).values({ userId: uid, title: b.title, body: b.body }); break;
    case "grant": await db.insert(t.pendingGrants).values({ userId: uid, kind: b.kind, payload: b.payload, reason: b.reason, requestedBy: admin.id }); break;
    case "setRole": await db.update(t.users).set({ role: b.role }).where(eq(t.users.id, uid)); break;
    case "verifyEmail": await db.update(t.users).set({ emailVerifiedAt: new Date() }).where(eq(t.users.id, uid)); break;
  }
  await logActivity({ userId: admin.id, action: `admin.user.${b.action}`, meta: { uid, ...b } });
  return { ok: true };
});
