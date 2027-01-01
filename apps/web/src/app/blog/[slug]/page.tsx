import { StartText } from "@/components/StartText";
import Link from "next/link";
import { ShareButtons } from "@/components/ShareButtons";
import { notFound } from "next/navigation";
import { db, t, eq, and, ne, desc } from "@aude/db";
import { Shell } from "@/components/Shell";
import { Markdown } from "@/components/Markdown";
import { coverOf, postDate as date } from "@/lib/blog";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await db.query.blogPosts.findFirst({ where: and(eq(t.blogPosts.slug, slug), eq(t.blogPosts.published, true)) });
  return p ? { title: p.title, description: p.excerpt } : { title: "블로그" };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await db.query.blogPosts.findFirst({ where: and(eq(t.blogPosts.slug, slug), eq(t.blogPosts.published, true)) });
  if (!p) notFound();
  const others = await db.select({ slug: t.blogPosts.slug, title: t.blogPosts.title, excerpt: t.blogPosts.excerpt, publishedAt: t.blogPosts.publishedAt }).from(t.blogPosts)
    .where(and(eq(t.blogPosts.published, true), ne(t.blogPosts.slug, slug))).orderBy(desc(t.blogPosts.publishedAt)).limit(2);
  const mins = Math.max(1, Math.round(p.content.replace(/\s+/g, "").length / 500));

  return (
    <Shell>
      <article className="mx-auto max-w-3xl">
        {/* 머리 */}
        <Link href="/blog" className="inline-flex items-center gap-1.5 text-sm text-muted transition hover:text-white">← 블로그</Link>
        <h1 className="mt-6 text-[clamp(2rem,4.5vw,3.25rem)] font-extrabold leading-[1.15] tracking-tight"><span className="text-grad">{p.title}</span></h1>
        <p className="mt-5 text-lg leading-8 text-muted">{p.excerpt}</p>
        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full border border-line bg-white/[0.04] px-3 py-1 text-muted">{date(p.publishedAt)}</span>
          <span className="rounded-full border border-line bg-white/[0.04] px-3 py-1 text-muted">{mins}분 읽기</span>
        </div>

        {/* 대표 그림 */}
        <div className="relative mt-10 overflow-hidden rounded-[2rem] border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src={`/img/${coverOf(slug, p.title)}.webp`} alt="" className="aspect-[16/8] w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#05060a]/70 via-transparent to-transparent" />
        </div>

        {/* 본문 */}
        <div className="mt-10"><Markdown text={p.content} size="lg" /></div>
        <div className="mt-10 border-t border-line pt-6"><ShareButtons url={`/blog/${slug}`} text={p.title} /></div>

        {/* 끝: 시작하기 */}
        <div className="relative mt-16 overflow-hidden rounded-[2rem] border border-accent/30 bg-[radial-gradient(70%_120%_at_0%_0%,rgba(139,107,255,.35),transparent)] p-8 md:p-10">
          <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">지금 바로 시작해 보세요.</h2>
          <p className="mt-2 text-muted"><StartText early="서버는 아직 준비 중이에요. 지금 가입하면 서버가 열린 뒤 1개월 무료로 쓸 수 있어요.">마크 서버나 작은 서버 2개를 무료로 만들 수 있어요.</StartText></p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/order?mode=free" className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px"><StartText>무료로 만들기</StartText></Link>
            <Link href="/order" className="rounded-full border border-white/20 px-6 py-3 text-sm font-bold transition hover:border-white/50">사양 보기</Link>
          </div>
        </div>
      </article>

      {/* 다른 글 */}
      {others.length > 0 && (
        <section className="mx-auto mt-16 max-w-3xl">
          <h2 className="text-sm font-bold tracking-widest text-muted">다른 글</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {others.map((o) => (
              <Link key={o.slug} href={`/blog/${o.slug}`} className="group overflow-hidden rounded-3xl border border-line bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-accent/60">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img loading="lazy" decoding="async" src={`/img/thumb/${coverOf(o.slug, o.title)}.webp`} alt="" className="aspect-[16/8] w-full object-cover" />
                <div className="p-5"><div className="font-bold group-hover:text-accent">{o.title}</div><div className="mt-1 line-clamp-2 text-sm text-muted">{o.excerpt}</div><div className="mt-2 text-xs text-muted">{date(o.publishedAt)}</div></div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </Shell>
  );
}
