import Link from "next/link";
import { db, t, eq, desc } from "@aude/db";
import { Shell } from "@/components/Shell";
import { coverOf, postDate } from "@/lib/blog";

export const dynamic = "force-dynamic";
export const metadata = { title: "블로그" };

export default async function Page() {
  const posts = await db.select({ slug: t.blogPosts.slug, title: t.blogPosts.title, excerpt: t.blogPosts.excerpt, publishedAt: t.blogPosts.publishedAt }).from(t.blogPosts).where(eq(t.blogPosts.published, true)).orderBy(desc(t.blogPosts.publishedAt));
  const [top, ...rest] = posts;
  return (
    <Shell hero={{ title: "블로그", accent: "소식과 가이드를 올려요" }}>
      {!top ? <p className="text-center text-muted">아직 글이 없어요.</p> : (
        <div className="mx-auto max-w-5xl space-y-6">
          {/* 가장 최근 글: 크게 */}
          <Link href={`/blog/${top.slug}`} className="group grid overflow-hidden rounded-[2rem] border border-line bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-accent/60 md:grid-cols-[1.15fr_1fr]">
            <div className="relative overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" decoding="async" src={`/img/${coverOf(top.slug, top.title)}.webp`} alt="" className="aspect-[16/10] h-full w-full object-cover transition duration-500 group-hover:scale-105" />
              <span className="absolute left-5 top-5 rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">새 글</span>
            </div>
            <div className="flex flex-col justify-center p-7 md:p-10">
              <div className="text-sm text-muted">{postDate(top.publishedAt)}</div>
              <h2 className="mt-3 text-2xl font-extrabold leading-snug tracking-tight md:text-3xl">{top.title}</h2>
              <p className="mt-3 line-clamp-3 leading-7 text-muted">{top.excerpt}</p>
              <span className="mt-6 inline-flex items-center gap-1.5 font-bold text-accent">읽어 보기 <span className="transition group-hover:translate-x-1">→</span></span>
            </div>
          </Link>

          {/* 나머지 글: 그림 카드 */}
          {rest.length > 0 && (
            <div className="grid gap-6 sm:grid-cols-2">
              {rest.map((p) => (
                <Link key={p.slug} href={`/blog/${p.slug}`} className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-accent/60">
                  <div className="overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img loading="lazy" decoding="async" src={`/img/thumb/${coverOf(p.slug, p.title)}.webp`} alt="" className="aspect-[16/9] w-full object-cover transition duration-500 group-hover:scale-105" />
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <div className="text-xs text-muted">{postDate(p.publishedAt)}</div>
                    <h2 className="mt-2 text-lg font-bold group-hover:text-accent">{p.title}</h2>
                    <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-muted">{p.excerpt}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}
