import Link from "next/link";
import { notFound } from "next/navigation";
import { db, t, eq } from "@aude/db";
import { Shell } from "@/components/Shell";
import { Markdown } from "@/components/Markdown";
import { LEGAL_DOCS, LEGAL_DEFAULT, LEGAL_EFFECTIVE } from "@/lib/legal";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  return { title: LEGAL_DOCS.find((d) => d.slug === doc)?.title ?? "약관" };
}

/** 법적 문서. 관리자 › 사이트 설정의 legal.<doc> 에 { content, updatedAt } 가 있으면 그것을, 없으면 기본 본문을 보여 준다 */
export default async function Page({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const meta = LEGAL_DOCS.find((d) => d.slug === doc);
  if (!meta) notFound();
  const row = await db.query.siteSettings.findFirst({ where: eq(t.siteSettings.key, `legal.${doc}`) }).catch(() => null);
  const v = row?.value as { content?: string; updatedAt?: string } | undefined;
  const content = v?.content?.trim() ? v.content : LEGAL_DEFAULT[doc] ?? "";
  return (
    <Shell hero={{ title: meta.title, sub: `시행일 ${v?.updatedAt ?? LEGAL_EFFECTIVE}` }}>
      <div className="mx-auto grid max-w-5xl gap-10 md:grid-cols-[200px_1fr]">
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {LEGAL_DOCS.map((d) => (
            <Link key={d.slug} href={`/legal/${d.slug}`} className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition ${d.slug === doc ? "bg-accent/20 text-white" : "text-muted hover:bg-white/[0.04] hover:text-white"}`}>{d.title}</Link>
          ))}
        </nav>
        <article className="legal min-w-0"><Markdown text={content} /></article>
      </div>
    </Shell>
  );
}
