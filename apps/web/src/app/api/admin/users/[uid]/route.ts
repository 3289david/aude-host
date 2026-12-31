import { z } from "zod";
import { db, t, eq, desc, ne, and, inArray } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { isFullAdmin } from "@aude/core/permissions";
import { sendMail, escapeHtml } from "@aude/core/mail";
import { sendSms, openPhone, smsReady } from "@aude/core/sms";
import { sendResetEmail } from "@/lib/auth";
import { route, requireAdminArea, body, notFound, forbidden, bad, rateLimit } from "@/lib/http";

export const GET = route<{ uid: string }>(async (_req, { uid }) => {
  await requireAdminArea("users");
  const u = await db.query.users.findFirst({ where: eq(t.users.id, uid) });
  if (!u) throw notFound();
  const { passwordHash: _p, totpSecret: _t, githubToken: _g, phoneEnc, ciHash: _c, phoneHash: _h, ...safe } = u;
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
  const phone = openPhone(phoneEnc), tickets = await db.select({ id: t.supportTickets.id, subject: t.supportTickets.subject, status: t.supportTickets.status, createdAt: t.supportTickets.createdAt }).from(t.supportTickets).where(eq(t.supportTickets.userId, uid)).orderBy(desc(t.supportTickets.createdAt)).limit(20);
  // 번호는 끝 네 자리만 보여 준다
  return { user: { ...safe, hasPassword: !!u.passwordHash, phoneLast4: phone ? phone.slice(-4) : null }, canSms: !!phone && smsReady(), servers, orders, points, logins, alts, tickets };
});

const S = z.discriminatedUnion("action", [
  z.object({ action: z.literal("ban"), reason: z.string().max(300) }),
  z.object({ action: z.literal("unban") }),
  z.object({ action: z.literal("message"), title: z.string().max(100), body: z.string().max(3000) }),
  z.object({ action: z.literal("grant"), kind: z.enum(["SERVER_DAYS", "EXTRA_RESOURCE"]), payload: z.record(z.union([z.string(), z.number()])), reason: z.string().min(2).max(300) }),
  z.object({ action: z.literal("setRole"), role: z.enum(["USER", "ADMIN"]) }),
  z.object({ action: z.literal("verifyEmail") }),
  z.object({ action: z.literal("logoutAll") }),
  z.object({ action: z.literal("resetPassword") }),
  z.object({ action: z.literal("note"), note: z.string().max(5000) }),
  z.object({ action: z.literal("email"), subject: z.string().min(1).max(150), body: z.string().min(1).max(10_000) }),
  z.object({ action: z.literal("sms"), body: z.string().min(1).max(900) }),
]);

export const POST = route<{ uid: string }>(async (req, { uid }) => {
  const admin = await requireAdminArea("users");
  const b = await body(req, S);
  if (b.action === "setRole" && !(await isFullAdmin(admin))) throw forbidden("관리자 역할은 전체 관리자만 바꿀 수 있어요.");
  if (b.action === "email" || b.action === "sms") await rateLimit(`admin-${b.action}:${admin.id}`, 100, 3600);
  const target = await db.query.users.findFirst({ where: eq(t.users.id, uid), columns: { role: true, email: true, phoneEnc: true, deletedAt: true } });
  if (!target) throw notFound();
  if (target.role === "ADMIN" && ["ban", "unban", "verifyEmail", "logoutAll", "resetPassword"].includes(b.action) && !(await isFullAdmin(admin))) throw forbidden("다른 관리자의 계정은 전체 관리자만 다룰 수 있어요.");
  switch (b.action) {
    case "ban": await db.update(t.users).set({ banned: true, banReason: b.reason }).where(eq(t.users.id, uid)); await db.delete(t.sessions).where(eq(t.sessions.userId, uid)); break;
    case "unban": await db.update(t.users).set({ banned: false, banReason: null }).where(eq(t.users.id, uid)); break;
    case "message": await db.insert(t.userMessages).values({ userId: uid, title: b.title, body: b.body }); break;
    case "grant": await db.insert(t.pendingGrants).values({ userId: uid, kind: b.kind, payload: b.payload, reason: b.reason, requestedBy: admin.id }); break;
    case "setRole": await db.update(t.users).set({ role: b.role }).where(eq(t.users.id, uid)); break;
    case "verifyEmail": await db.update(t.users).set({ emailVerifiedAt: new Date() }).where(eq(t.users.id, uid)); break;
    case "logoutAll": await db.delete(t.sessions).where(eq(t.sessions.userId, uid)); break;
    case "resetPassword":
      if (target.deletedAt) throw bad("탈퇴한 회원이에요.");
      await rateLimit(`admin-reset:${uid}`, 5, 3600);
      try { await sendResetEmail({ id: uid, email: target.email }); } catch (e) { throw bad(`메일을 보내지 못했어요: ${e instanceof Error ? e.message : e}`); }
      break;
    case "note": await db.update(t.users).set({ adminNote: b.note.trim() || null }).where(eq(t.users.id, uid)); break;
    case "email":
      if (target.deletedAt) throw bad("탈퇴한 회원이에요.");
      try { await sendMail(target.email, b.subject, escapeHtml(b.body).replace(/\n/g, "<br>")); } catch (e) { throw bad(`메일을 보내지 못했어요: ${e instanceof Error ? e.message : e}`); }
      break;
    case "sms": {
      const to = openPhone(target.phoneEnc); if (!to) throw bad("저장된 휴대폰 번호가 없어요."); if (target.deletedAt) throw bad("탈퇴한 회원이에요.");
      try { await sendSms(to, `[Audest] ${b.body}`); } catch (e) { throw bad(e instanceof Error ? e.message : "문자를 보내지 못했어요."); }
      break;
    }
  }
  await logActivity({ userId: admin.id, action: `admin.user.${b.action}`, meta: { uid, ...(b.action === "note" ? {} : b) } });
  return { ok: true };
});
