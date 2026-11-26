import { notFound } from "next/navigation";
import { db, t, eq } from "@aude/db";
import { Shell } from "@/components/Shell";
import { Markdown } from "@/components/Markdown";

export const dynamic = "force-dynamic";

const DOCS: Record<string, string> = { terms: "이용약관", refund: "환불정책", "fair-use": "공정이용정책", privacy: "개인정보처리방침" };

/** 법적 문서 본문은 관리자 > 사이트 설정의 legal.<doc> 키에 { "content": "..." } 로 저장 */
export default async function Page({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const title = DOCS[doc];
  if (!title) notFound();
  const row = await db.query.siteSettings.findFirst({ where: eq(t.siteSettings.key, `legal.${doc}`) });
  const v = row?.value as { content?: string; updatedAt?: string } | undefined;
  return (
    <Shell hero={{ title, sub: v?.updatedAt ? `시행일 ${v.updatedAt}` : undefined }}>
      <article className="mx-auto max-w-3xl">
        <div>{v?.content ? <Markdown text={v.content} /> : <p className="text-muted">아직 게시되지 않았습니다.</p>}</div>
      </article>
    </Shell>
  );
}
