import { notices } from "@aude/core/notices";
import { z } from "zod";
import { db, t, eq, asc } from "@aude/db";
import { hasAdminArea } from "@aude/core/permissions";
import { route, requireUser, body, notFound, bad } from "@/lib/http";

async function load(tid: string, userId: string, isAdmin: boolean) {
  const tk = await db.query.supportTickets.findFirst({ where: eq(t.supportTickets.id, tid) });
  if (!tk || (tk.userId !== userId && !isAdmin)) throw notFound();
  return tk;
}

export const GET = route<{ tid: string }>(async (_req, { tid }) => {
  const u = await requireUser();
  const tk = await load(tid, u.id, await hasAdminArea(u, "support"));
  const messages = await db.select({ id: t.supportMessages.id, body: t.supportMessages.body, isStaff: t.supportMessages.isStaff, isAi: t.supportMessages.isAi, createdAt: t.supportMessages.createdAt, author: t.users.name })
    .from(t.supportMessages).innerJoin(t.users, eq(t.users.id, t.supportMessages.authorId)).where(eq(t.supportMessages.ticketId, tid)).orderBy(asc(t.supportMessages.createdAt));
  return { ticket: tk, messages };
});

export const POST = route<{ tid: string }>(async (req, { tid }) => {
  const u = await requireUser();
  const isStaff = await hasAdminArea(u, "support");
  const tk = await load(tid, u.id, isStaff);
  const b = await body(req, z.object({ body: z.string().min(1).max(5000).optional(), close: z.boolean().optional() }));
  if (b.close) {
    await db.update(t.supportTickets).set({ status: "CLOSED" }).where(eq(t.supportTickets.id, tid));
    return { ok: true };
  }
  if (!b.body) throw bad("내용을 입력하세요.");
  if (tk.status === "CLOSED" && !isStaff) throw bad("닫힌 티켓이에요.");
  await db.insert(t.supportMessages).values({ ticketId: tid, authorId: u.id, body: b.body, isStaff });
  await db.update(t.supportTickets).set({ status: isStaff ? "ANSWERED" : "OPEN" }).where(eq(t.supportTickets.id, tid));
  if (isStaff && tk.userId !== u.id) {
    await db.insert(t.userMessages).values({ userId: tk.userId, title: "지원 티켓 답변", body: `"${tk.subject}" 에 답변이 등록되었습니다.` });
    const owner = await db.query.users.findFirst({ where: eq(t.users.id, tk.userId) });
    if (owner) void notices.ticketAnswered(owner, { ticketId: tid, subject: tk.subject });
  }
  return { ok: true };
});
