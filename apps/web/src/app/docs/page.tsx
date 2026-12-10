import { Shell } from "@/components/Shell";
import { DocsBrowser } from "@/components/HelpSearch";

export const metadata = { title: "사용 가이드", description: "Audest Hosting 서버 만들기부터 플러그인, 백업, 봇, 데이터베이스까지 하나씩 따라 하는 가이드." };

export default function Page() {
  return (
    <Shell hero={{ title: "사용 가이드", accent: "하나씩 따라 해 보세요" }}>
      <DocsBrowser />
      <div className="mx-auto mt-14 flex max-w-5xl flex-wrap items-center justify-center gap-3 text-sm">
        <a href="/faq" className="rounded-full bg-white/[0.06] px-5 py-2.5 font-semibold text-muted transition hover:text-white">자주 묻는 질문</a>
        <a href="/docs/api" className="rounded-full bg-white/[0.06] px-5 py-2.5 font-semibold text-muted transition hover:text-white">API 문서 (개발자)</a>
        <a href="/support" className="rounded-full bg-white px-5 py-2.5 font-bold text-[#05060a]">고객지원 채팅</a>
      </div>
    </Shell>
  );
}
