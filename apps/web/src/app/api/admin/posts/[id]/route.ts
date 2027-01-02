import { db, t, eq } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { z } from "zod";
import { route, requireAdminArea, body, notFound } from "@/lib/http";
import { BarInput, makeBar } from "@/lib/notice";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireAdminArea("content");
  const p = await db.query.blogPosts.findFirst({ where: eq(t.blogPosts.id, id) });
  if (!p) throw notFound("글을 찾을 수 없어요.");
  return p;
});
/** 글은 그대로 두고 대시보드와 홈에 보일 한 줄만 바꾼다 */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const admin = await requireAdminArea("content"), b = await body(req, z.object({ bar: BarInput }));
  const p = await db.query.blogPosts.findFirst({ where: eq(t.blogPosts.id, id) });
  if (!p || p.kind !== "notice") throw notFound("공지를 찾을 수 없어요.");
  await db.update(t.blogPosts).set({ bar: makeBar(b.bar, p.bar, p.publishedAt) }).where(eq(t.blogPosts.id, id));
  await logActivity({ userId: admin.id, action: "admin.post.bar", meta: { id, title: p.title, text: b.bar?.text ?? null } });
  return { ok: true };
});
export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const admin = await requireAdminArea("content");
  const [p] = await db.delete(t.blogPosts).where(eq(t.blogPosts.id, id)).returning({ title: t.blogPosts.title });
  await logActivity({ userId: admin.id, action: "admin.post.delete", meta: { id, title: p?.title } });
  return { ok: true };
});
