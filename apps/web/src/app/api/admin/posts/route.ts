import { z } from "zod";
import { db, t, eq, and, ne, desc } from "@aude/db";
import { randomToken } from "@aude/core/security";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, bad, notFound } from "@/lib/http";
import { BarInput, makeBar } from "@/lib/notice";

/** 공지 · 블로그 글 목록 (본문은 빼고) */
export const GET = route(async () => {
  await requireAdminArea("content");
  const p = t.blogPosts;
  return db.select({ id: p.id, slug: p.slug, title: p.title, kind: p.kind, cover: p.cover, pinned: p.pinned, bar: p.bar, published: p.published, publishedAt: p.publishedAt, updatedAt: p.updatedAt }).from(p).orderBy(desc(p.createdAt)).limit(500);
});

const Post = z.object({
  id: z.string().max(60).nullable().optional(), kind: z.enum(["blog", "notice"]), title: z.string().trim().min(1, "제목을 적어 주세요.").max(120), content: z.string().trim().min(1, "내용을 적어 주세요.").max(100_000),
  excerpt: z.string().trim().max(200).default(""), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{0,80}$/, "글 주소는 영어 소문자, 숫자, - 만 쓸 수 있어요.").default(""),
  cover: z.string().max(200).regex(/^([a-z0-9-]+|\/api\/posts\/img\/[A-Za-z0-9_-]+)$/).nullable().default(null), pinned: z.boolean().default(false), bar: BarInput.default(null), published: z.boolean(), /** 예약: 이때 공개 */ publishAt: z.string().datetime({ offset: true }).nullable().optional(),
});
/** 요약을 비우면 본문 앞부분으로 */
const firstWords = (s: string) => s.replace(/```[\s\S]*?```/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|`/g, "").replace(/^(#{1,3}|>|[-*]|\d+\.|\|)\s*/gm, "").replace(/[|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 110);

/** 새 글 저장 · 고치기 */
export const POST = route(async (req) => {
  const admin = await requireAdminArea("content"), b = await body(req, Post);
  const old = b.id ? await db.query.blogPosts.findFirst({ where: eq(t.blogPosts.id, b.id) }) : null;
  if (b.id && !old) throw notFound("글을 찾을 수 없어요.");
  const slug = b.slug || old?.slug || `${b.kind === "notice" ? "notice" : "post"}-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4) || "1"}`;
  const [same] = await db.select({ id: t.blogPosts.id }).from(t.blogPosts).where(and(eq(t.blogPosts.slug, slug), old ? ne(t.blogPosts.id, old.id) : undefined)).limit(1);
  if (same) throw bad("같은 주소를 쓰는 글이 있어요. 글 주소를 바꿔 주세요.");
  // 공개한 날: 예약한 때, 이미 공개한 글이면 그대로, 아니면 지금
  const out = old?.published && old.publishedAt && old.publishedAt <= new Date() ? old.publishedAt : null;
  const publishedAt = !b.published ? null : b.publishAt ? new Date(b.publishAt) : out ?? new Date();
  const set = { kind: b.kind, title: b.title, content: b.content, excerpt: b.excerpt || firstWords(b.content) || b.title, slug, cover: b.cover, pinned: b.kind === "notice" && b.pinned, bar: b.kind === "notice" ? makeBar(b.bar, old?.bar, publishedAt) : null, published: b.published, publishedAt, updatedAt: new Date() };
  const [row] = old ? await db.update(t.blogPosts).set(set).where(eq(t.blogPosts.id, old.id)).returning() : await db.insert(t.blogPosts).values(set).returning();
  await logActivity({ userId: admin.id, action: old ? "admin.post.update" : "admin.post.create", meta: { id: row!.id, title: b.title, kind: b.kind, published: b.published } });
  return row;
});
