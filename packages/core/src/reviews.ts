// 이용 후기 · 고객 사례
// - 서버를 실제로 만든 회원만 쓸 수 있다 (가짜 후기 방지). 한 사람에 하나, 고치면 덮어쓴다.
// - 관리자가 확인(approved)해야 공개된다. 고치면 다시 확인 대기로.
// - featured 는 '고객 사례' 로 홈 · 후기 페이지 위쪽에 크게 보인다.
import { db, t, eq, and, desc, asc, count, avg, inArray } from "@aude/db";

const CAT_KO: Record<string, string> = {
  MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", GAME: "게임 서버", APP: "웹사이트 · 앱",
  DATABASE: "데이터베이스", LAVALINK: "음악 봇 (Lavalink)", VOICE: "음성 서버", GENERAL: "서버",
};

export type PublicReview = {
  id: string; name: string; rating: number; body: string; label: string | null; story: string | null; featured: boolean;
  /** 실제로 쓰는 서버 종류 (회원의 서버에서 자동으로) */
  uses: string[];
  /** 첫 서버를 만든 날 */
  since: Date | null;
  createdAt: Date;
};

/** 이름은 가운데를 가린다: 홍길동 → 홍*동, devtest → de***st */
export function maskName(name: string) {
  const n = name.trim();
  if (n.length <= 1) return "*";
  if (n.length === 2) return n[0] + "*";
  const keep = n.length <= 4 ? 1 : 2;
  return n.slice(0, keep) + "*".repeat(Math.max(1, n.length - keep * 2)) + n.slice(-keep);
}

/** 회원마다 쓰는 서버 종류와 첫 서버 날짜 */
async function usage(userIds: string[]) {
  const out = new Map<string, { uses: string[]; since: Date | null }>();
  if (!userIds.length) return out;
  const rows = await db.select({ ownerId: t.servers.ownerId, category: t.servers.category, createdAt: t.servers.createdAt })
    .from(t.servers).where(inArray(t.servers.ownerId, userIds)).orderBy(asc(t.servers.createdAt));
  for (const r of rows) {
    const cur = out.get(r.ownerId) ?? { uses: [], since: r.createdAt };
    const ko = CAT_KO[r.category] ?? "서버";
    if (!cur.uses.includes(ko)) cur.uses.push(ko);
    out.set(r.ownerId, cur);
  }
  return out;
}

const visible = and(eq(t.reviews.approved, true), eq(t.reviews.hidden, false));

export async function publicReviews(opts: { limit?: number; featured?: boolean } = {}): Promise<PublicReview[]> {
  const where = opts.featured ? and(visible, eq(t.reviews.featured, true)) : visible;
  const rows = await db.select({
    id: t.reviews.id, userId: t.reviews.userId, name: t.users.name, rating: t.reviews.rating, body: t.reviews.body,
    label: t.reviews.label, story: t.reviews.story, featured: t.reviews.featured, createdAt: t.reviews.createdAt,
  }).from(t.reviews).innerJoin(t.users, eq(t.users.id, t.reviews.userId))
    .where(where).orderBy(desc(t.reviews.featured), desc(t.reviews.createdAt)).limit(opts.limit ?? 60);
  const u = await usage(rows.map((r) => r.userId));
  return rows.map(({ userId, ...r }) => ({ ...r, name: maskName(r.name), uses: u.get(userId)?.uses ?? [], since: u.get(userId)?.since ?? null }));
}

/** 공개된 후기 수 · 평균 별점 */
export async function reviewStats() {
  const [r] = await db.select({ n: count(), avg: avg(t.reviews.rating) }).from(t.reviews).where(visible);
  return { count: r?.n ?? 0, average: r?.avg ? Math.round(Number(r.avg) * 10) / 10 : 0 };
}

/** 서버를 한 번이라도 만든 회원만 */
export async function canReview(userId: string) {
  const [s] = await db.select({ n: count() }).from(t.servers).where(eq(t.servers.ownerId, userId));
  return (s?.n ?? 0) > 0;
}

export async function myReview(userId: string) {
  const r = await db.query.reviews.findFirst({ where: eq(t.reviews.userId, userId) });
  return r ? { rating: r.rating, body: r.body, label: r.label, story: r.story, approved: r.approved, hidden: r.hidden, featured: r.featured } : null;
}

export async function saveReview(userId: string, input: { rating: number; body: string; label?: string | null; story?: string | null }) {
  if (!(await canReview(userId))) throw new Error("서버를 만들어 써 본 뒤에 후기를 남길 수 있어요.");
  const rating = Math.max(1, Math.min(5, Math.round(input.rating)));
  const body = input.body.trim().slice(0, 300);
  if (body.length < 10) throw new Error("열 글자 이상 써 주세요.");
  const label = input.label?.trim().slice(0, 30) || null;
  const story = input.story?.trim().slice(0, 1500) || null;
  const now = new Date();
  // 고치면 다시 확인 대기 (확인된 내용만 공개)
  await db.insert(t.reviews).values({ userId, rating, body, label, story })
    .onConflictDoUpdate({ target: t.reviews.userId, set: { rating, body, label, story, approved: false, updatedAt: now } });
}

export async function deleteMyReview(userId: string) {
  await db.delete(t.reviews).where(eq(t.reviews.userId, userId));
}

// ── 관리자 ──

export type ReviewFilter = "pending" | "public" | "hidden";

export async function adminReviews(filter: ReviewFilter) {
  const where = filter === "pending" ? and(eq(t.reviews.approved, false), eq(t.reviews.hidden, false))
    : filter === "hidden" ? eq(t.reviews.hidden, true) : visible;
  const rows = await db.select({
    id: t.reviews.id, userId: t.reviews.userId, name: t.users.name, email: t.users.email, rating: t.reviews.rating, body: t.reviews.body,
    label: t.reviews.label, story: t.reviews.story, approved: t.reviews.approved, hidden: t.reviews.hidden, featured: t.reviews.featured, updatedAt: t.reviews.updatedAt,
  }).from(t.reviews).innerJoin(t.users, eq(t.users.id, t.reviews.userId)).where(where).orderBy(desc(t.reviews.updatedAt)).limit(200);
  const u = await usage(rows.map((r) => r.userId));
  return rows.map((r) => ({ ...r, uses: u.get(r.userId)?.uses ?? [], since: u.get(r.userId)?.since ?? null }));
}

export async function pendingReviewCount() {
  const [r] = await db.select({ n: count() }).from(t.reviews).where(and(eq(t.reviews.approved, false), eq(t.reviews.hidden, false)));
  return r?.n ?? 0;
}

/** 관리자: 공개 · 숨기기 · 고객 사례로 */
export async function setReview(id: string, set: { approved?: boolean; hidden?: boolean; featured?: boolean }) {
  const patch: typeof set = { ...set };
  if (set.featured) { patch.approved = true; patch.hidden = false; }
  if (set.approved) patch.hidden = false;
  if (set.hidden) patch.featured = false;
  await db.update(t.reviews).set(patch).where(eq(t.reviews.id, id));
  // 후기 이벤트: 승인되면 쓴 사람에게 쿠폰 (한 번만)
  if (patch.approved) await import("./events").then((m) => m.rewardReview(id)).catch(() => undefined);
}
