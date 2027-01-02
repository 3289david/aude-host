import { db, t, eq } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, notFound } from "@/lib/http";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  await requireAdminArea("content");
  const p = await db.query.blogPosts.findFirst({ where: eq(t.blogPosts.id, id) });
  if (!p) throw notFound("글을 찾을 수 없어요.");
  return p;
});
export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const admin = await requireAdminArea("content");
  const [p] = await db.delete(t.blogPosts).where(eq(t.blogPosts.id, id)).returning({ title: t.blogPosts.title });
  await logActivity({ userId: admin.id, action: "admin.post.delete", meta: { id, title: p?.title } });
  return { ok: true };
});
