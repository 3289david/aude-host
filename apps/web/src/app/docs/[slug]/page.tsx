import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell } from "@/components/Shell";
import { Markdown } from "@/components/Markdown";
import { DOCS, DOC_CATS, docOf } from "@/lib/help";

export function generateStaticParams() { return DOCS.map((d) => ({ slug: d.slug })); }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const d = docOf((await params).slug);
  return d ? { title: `${d.title} · 가이드`, description: d.desc } : { title: "가이드" };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const d = docOf((await params).slug);
  if (!d) notFound();
  const cat = DOC_CATS.find((c) => c.id === d.cat)!;
  const same = DOCS.filter((x) => x.cat === d.cat);
  const i = DOCS.indexOf(d);
  const prev = DOCS[i - 1], next = DOCS[i + 1];
  return (
    <Shell>
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-10 lg:grid-cols-[220px_1fr]">
        {/* 같은 분류의 다른 가이드 */}
        <aside className="order-2 lg:order-1">
          <div className="lg:sticky lg:top-24">
            <Link href="/docs" className="text-sm text-muted hover:text-white">← 모든 가이드</Link>
            <div className="mt-5 text-xs font-bold tracking-wider text-muted">{cat.name}</div>
            <nav className="mt-2 space-y-1">
              {same.map((x) => <Link key={x.slug} href={`/docs/${x.slug}`} className={`block rounded-lg px-3 py-2 text-sm transition ${x.slug === d.slug ? "bg-accent/20 font-bold text-white" : "text-muted hover:bg-white/[0.04] hover:text-white"}`}>{x.title}</Link>)}
            </nav>
          </div>
        </aside>

        <article className="order-1 min-w-0 lg:order-2">
          <div className="text-sm font-bold text-accent">{cat.name} · {d.minutes}분</div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">{d.title}</h1>
          <p className="mt-2 text-lg text-muted">{d.desc}</p>
          <div className="mt-8"><Markdown text={d.body.trim()} /></div>

          <div className="mt-12 grid gap-3 sm:grid-cols-2">
            {prev ? <Link href={`/docs/${prev.slug}`} className="rounded-2xl border border-line px-5 py-4 transition hover:border-accent/60"><div className="text-xs text-muted">← 이전</div><div className="mt-1 font-bold">{prev.title}</div></Link> : <span />}
            {next && <Link href={`/docs/${next.slug}`} className="rounded-2xl border border-line px-5 py-4 text-right transition hover:border-accent/60"><div className="text-xs text-muted">다음 →</div><div className="mt-1 font-bold">{next.title}</div></Link>}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/[0.03] px-5 py-4">
            <span className="text-sm text-muted">그래도 잘 안 되나요?</span>
            <span className="flex gap-2">
              <a href="/faq" className="rounded-full bg-white/[0.06] px-4 py-2 text-sm font-semibold">자주 묻는 질문</a>
              <a href="/support" className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a]">물어보기</a>
            </span>
          </div>
        </article>
      </div>
    </Shell>
  );
}
