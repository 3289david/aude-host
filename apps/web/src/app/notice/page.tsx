import Link from "next/link";
import { db, t, desc } from "@aude/db";
import { Shell } from "@/components/Shell";
import { postDate, visible } from "@/lib/blog";

export const dynamic = "force-dynamic";
export const metadata = { title: "공지사항", description: "점검, 업데이트, 이용 안내를 알려 드려요." };

export default async function Page() {
  const posts = await db.select({ slug: t.blogPosts.slug, title: t.blogPosts.title, pinned: t.blogPosts.pinned, publishedAt: t.blogPosts.publishedAt }).from(t.blogPosts).where(visible("notice")).orderBy(desc(t.blogPosts.pinned), desc(t.blogPosts.publishedAt)).limit(200);
  return (
    <Shell>
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">공지사항</h1>
        {!posts.length ? <p className="mt-8 rounded-3xl border border-line bg-white/[0.02] px-6 py-14 text-center text-muted">아직 올라온 공지가 없어요.</p> : (
          <div className="mt-8 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
            {posts.map((p) => (
              <Link key={p.slug} href={`/notice/${p.slug}`} className="flex items-center gap-4 px-5 py-5 transition hover:bg-white/[0.04] max-sm:flex-col max-sm:items-start max-sm:gap-1.5 md:px-7">
                <span className="min-w-0 flex-1 break-keep font-bold md:text-lg">{p.pinned && <span className="mr-2 inline-block rounded-full bg-accent px-2.5 py-0.5 align-middle text-xs font-bold">중요</span>}{p.title}</span>
                <span className="shrink-0 text-sm text-muted">{postDate(p.publishedAt)}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </Shell>
  );
}
