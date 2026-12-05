// 이용 후기: 실제로 서비스를 쓴 회원만 쓸 수 있다 (가짜 후기 방지). 한 사람에 하나, 고치면 덮어쓴다.
import { db, t, eq, and, desc, count } from "@aude/db";

export type PublicReview = { id: string; name: string; rating: number; body: string; label: string | null; createdAt: Date };

/** 이름은 가운데를 가린다: 홍길동 → 홍*동, devtest → de***st */
function mask(name: string) {
  const n = name.trim();
  if (n.length <= 1) return "*";
  if (n.length === 2) return n[0] + "*";
  const keep = n.length <= 4 ? 1 : 2;
  return n.slice(0, keep) + "*".repeat(Math.max(1, n.length - keep * 2)) + n.slice(-keep);
}

export async function publicReviews(limit = 12): Promise<PublicReview[]> {
  const rows = await db.select({ id: t.reviews.id, name: t.users.name, rating: t.reviews.rating, body: t.reviews.body, label: t.reviews.label, createdAt: t.reviews.createdAt })
    .from(t.reviews).innerJoin(t.users, eq(t.users.id, t.reviews.userId))
    .where(eq(t.reviews.hidden, false)).orderBy(desc(t.reviews.createdAt)).limit(limit);
  return rows.map((r) => ({ ...r, name: mask(r.name) }));
}

/** 서버나 Aude Link 를 한 번이라도 만든 회원만 */
export async function canReview(userId: string) {
  const [s] = await db.select({ n: count() }).from(t.servers).where(eq(t.servers.ownerId, userId));
  if ((s?.n ?? 0) > 0) return true;
  const [l] = await db.select({ n: count() }).from(t.tunnels).where(eq(t.tunnels.userId, userId));
  return (l?.n ?? 0) > 0;
}

export async function myReview(userId: string) {
  return db.query.reviews.findFirst({ where: eq(t.reviews.userId, userId) });
}

export async function saveReview(userId: string, input: { rating: number; body: string; label?: string | null }) {
  if (!(await canReview(userId))) throw new Error("서버를 써 본 뒤에 후기를 남길 수 있어요.");
  const rating = Math.max(1, Math.min(5, Math.round(input.rating)));
  const body = input.body.trim();
  if (body.length < 5) throw new Error("다섯 글자 이상 써 주세요.");
  const label = input.label?.trim().slice(0, 30) || null;
  const now = new Date();
  await db.insert(t.reviews).values({ userId, rating, body: body.slice(0, 300), label })
    .onConflictDoUpdate({ target: t.reviews.userId, set: { rating, body: body.slice(0, 300), label, updatedAt: now } });
}

export async function deleteMyReview(userId: string) {
  await db.delete(t.reviews).where(eq(t.reviews.userId, userId));
}

/** 관리자: 숨기기 · 다시 보이기 */
export async function setReviewHidden(id: string, hidden: boolean) {
  await db.update(t.reviews).set({ hidden }).where(and(eq(t.reviews.id, id)));
}
