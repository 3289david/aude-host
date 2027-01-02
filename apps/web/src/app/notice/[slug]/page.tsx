import Link from "next/link";
import { notFound } from "next/navigation";
import { db, t, eq, and } from "@aude/db";
import { Shell } from "@/components/Shell";
import { Markdown } from "@/components/Markdown";
import { postDate, visible } from "@/lib/blog";

export const dynamic = "force-dynamic";
const find = (slug: string) => db.query.blogPosts.findFirst({ where: and(eq(t.blogPosts.slug, slug), visible("notice")) });

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const p = await find((await params).slug);
  return p ? { title: p.title, description: p.excerpt } : { title: "공지사항" };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const p = await find((await params).slug);
  if (!p) notFound();
  return (
    <Shell>
      <article className="mx-auto max-w-3xl">
        <Link href="/notice" className="text-sm text-muted transition hover:text-white">← 공지사항</Link>
        <h1 className="mt-5 break-keep text-3xl font-extrabold leading-tight tracking-tight md:text-4xl">{p.title}</h1>
        <p className="mt-3 text-sm text-muted">{postDate(p.publishedAt)}</p>
        {p.cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.cover.startsWith("/") ? p.cover : `/img/${p.cover}.webp`} alt="" className="mt-8 aspect-[16/8] w-full rounded-3xl border border-line object-cover" />
        )}
        <div className="mt-8 border-t border-line pt-4"><Markdown text={p.content} size="lg" /></div>
      </article>
    </Shell>
  );
}
