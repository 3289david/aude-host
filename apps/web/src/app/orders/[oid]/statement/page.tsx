import { notFound, redirect } from "next/navigation";
import { db, t, eq, and } from "@aude/db";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { eligibility, statementHtml } from "@aude/core/taxDocs";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "거래명세서" };
export const dynamic = "force-dynamic";

/** 인쇄 · PDF 저장용 거래명세서 (흰 종이 모양) */
export default async function Page({ params }: { params: Promise<{ oid: string }> }) {
  const { oid } = await params;
  const u = await getUser();
  if (!u) redirect(await backTo(`/orders/${oid}/statement`));
  const o = await db.query.orders.findFirst({ where: and(eq(t.orders.id, oid), eq(t.orders.userId, u.id)) });
  if (!o || !eligibility(o).statement) notFound();
  return (
    <div className="min-h-screen bg-[#ecebe6] px-4 py-10 text-[#1c1c1a] print:bg-white print:p-0">
      <div className="mx-auto max-w-[720px] bg-white p-8 shadow-[0_10px_40px_-10px_rgba(0,0,0,.25)] sm:p-12 print:max-w-none print:p-0 print:shadow-none">
        <div className="flex items-end justify-between border-b-2 border-[#1c1c1a] pb-4">
          <h1 className="text-3xl font-extrabold tracking-[0.3em]">거래명세서</h1>
          <span className="text-sm font-semibold">Audest</span>
        </div>
        <div className="mt-6" dangerouslySetInnerHTML={{ __html: statementHtml(o, u) }} />
        <p className="mt-8 text-xs text-[#6b6b66]">위 금액을 정히 영수(청구)합니다. 이 문서는 거래 확인용이며 세금계산서 · 현금영수증을 대신하지 않아요.</p>
      </div>
      <div className="mx-auto mt-6 flex max-w-[720px] justify-center gap-3 print:hidden">
        <a href={`/orders/${o.id}`} className="rounded-full border border-[#1c1c1a]/20 px-5 py-2.5 text-sm font-semibold">주문으로</a>
        <PrintButton />
      </div>
    </div>
  );
}
