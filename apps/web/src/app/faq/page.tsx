import { Shell } from "@/components/Shell";
import { FaqBrowser } from "@/components/HelpSearch";
import { FAQ } from "@/lib/help";

export const metadata = { title: "자주 묻는 질문", description: "Audest Hosting 무료 서버, 요금, 결제, 마인크래프트, 봇, 데이터베이스에 대해 자주 묻는 질문." };

// 검색 엔진이 질문 · 답을 바로 보여주도록
const ld = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.flatMap((g) => g.items).map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })) };

export default function Page() {
  return (
    <Shell hero={{ title: "자주 묻는 질문", accent: "궁금한 걸 찾아보세요" }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\u003c") }} />
      <FaqBrowser />
      <div className="mx-auto mt-14 grid max-w-3xl gap-3 sm:grid-cols-2">
        <a href="/docs" className="group rounded-2xl border border-line bg-white/[0.03] px-5 py-5 transition hover:-translate-y-0.5 hover:border-accent/60"><div className="text-xs font-bold text-muted">하나씩 따라 하기</div><div className="mt-1 text-lg font-extrabold">사용 가이드 <span className="inline-block transition group-hover:translate-x-1">→</span></div></a>
        <a href="/support" className="group rounded-2xl border border-line bg-white/[0.03] px-5 py-5 transition hover:-translate-y-0.5 hover:border-accent/60"><div className="text-xs font-bold text-muted">답을 못 찾았다면</div><div className="mt-1 text-lg font-extrabold">고객지원 채팅 <span className="inline-block transition group-hover:translate-x-1">→</span></div></a>
      </div>
    </Shell>
  );
}
