import { launchState } from "@aude/core/launch";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { ServerPlans } from "@/components/PlanCards";

export const dynamic = "force-dynamic";
export const metadata = { title: "요금제", description: "무료 서버부터 시작하세요. 크기만 고르면 끝, 30일 단위로 결제해요." };

const GREEN = "#6ee7a0";

export default async function Pricing() {
  return (
    <Shell bare dark stars>
      <div className="mx-auto max-w-7xl px-5 py-16">
        <div className="text-center">
          <h1 className="fp-h-xl font-extrabold tracking-tight"><span className="text-grad">요금제</span></h1>
        </div>

        {/* 서버 (가장 크게) */}
        <section className="mt-16">
          <h2 className="fp-h font-extrabold tracking-tight">서버</h2>
          <div className="mt-8"><ServerPlans early={!(await launchState()).open} /></div>
        </section>

        {/* Shield */}
        <section className="mt-20 grid items-center gap-8 rounded-[2rem] border border-[#6ee7a0]/30 bg-[#6ee7a0]/[0.04] p-8 md:grid-cols-[1fr_1.3fr] md:p-10">
          <div>
            <div className="flex items-center gap-3"><h2 className="text-2xl font-bold">Audefend</h2><span className="rounded-full bg-[#6ee7a0] px-2.5 py-0.5 text-xs font-bold text-[#05060a]">기본 포함</span></div>
            <div className="mt-4 text-4xl font-extrabold">0원</div>
            <Link href="/shield" className="mt-6 inline-block text-sm text-muted hover:text-white">자세히 →</Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {["서버를 멈추게 하는 공격을 막아요", "봇과 가짜 접속을 막아요", "나라별로 접속을 막을 수 있어요", "공격이 오면 자동으로 더 강하게 막아요"].map((x) => (
              <li key={x} className="flex gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4 text-[15px] text-white/85"><span style={{ color: GREEN }}>✓</span>{x}</li>
            ))}
          </ul>
        </section>

        {/* 자주 묻는 것 */}
        <h2 className="mt-20 text-2xl font-bold">자주 묻는 것</h2>
        <div className="mt-5 divide-y divide-line rounded-3xl border border-line bg-white/[0.02]">
          {[
            ["자동으로 결제되나요?", "아니요. 30일이 끝나기 전에 직접 연장해요."],
            ["무료 서버는 계속 쓸 수 있나요?", "7일마다 버튼 한 번으로 연장하면 계속 쓸 수 있어요."],
            ["나중에 크기를 바꿀 수 있나요?", "언제든 키울 수 있어요. 남은 기간만큼만 차액을 내요."],
          ].map(([q, a]) => (
            <div key={q} className="px-6 py-5"><div className="font-semibold">{q}</div><p className="mt-1 text-sm text-muted">{a}</p></div>
          ))}
        </div>
        <a href="/faq" className="mt-4 inline-block text-sm font-semibold text-accent">질문 더 보기 →</a>
      </div>
    </Shell>
  );
}
