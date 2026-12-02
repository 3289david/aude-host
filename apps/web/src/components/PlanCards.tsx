import Link from "next/link";
import { TUNNEL_PLANS } from "@aude/core/tunnels";

const TIERS = [4, 8, 16, 32];
const FIT: Record<number, string> = { 4: "친구 몇 명과", 8: "여럿이 함께", 16: "모드 · 큰 월드", 32: "커뮤니티 서버" };
/** 모든 요금제에 들어 있는 것 */
const INCLUDED = ["자동 백업", "무료 주소", "AI 도우미"];
const GREEN = "#6ee7a0";

function Check({ children }: { children: React.ReactNode }) {
  return <li className="flex items-center gap-2.5 whitespace-nowrap"><span style={{ color: GREEN }}>✓</span>{children}</li>;
}

/** 서버 요금제: 무료는 넓은 띠, 사양 4개는 화면 크기에 맞춰 1 · 2 · 4 칸 */
export function ServerPlans({ price }: { price: { ramPerGbKrw: number; cpuPer100Krw: number; diskIncludedGb: number } }) {
  return (
    <div className="space-y-4">
      <div className="reveal flex flex-col gap-5 rounded-3xl border border-[#8fc6ff]/40 bg-[#8fc6ff]/[0.06] p-7 md:flex-row md:items-center md:p-8">
        <div className="md:w-56">
          <div className="text-lg font-bold text-[#8fc6ff]">무료</div>
          <div className="mt-1 text-5xl font-extrabold">0원</div>
          <div className="mt-1 text-base text-muted">7일마다 연장</div>
        </div>
        <ul className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 text-base text-white/85 sm:grid-cols-3 sm:text-lg">
          <Check>메모리 4 GB</Check><Check>저장공간 20 GB</Check><Check>서버 1개</Check>
          {INCLUDED.map((x) => <Check key={x}>{x}</Check>)}
        </ul>
        <Link href="/order?mode=free&line=MINECRAFT" className="rounded-full bg-[#a9d4ff] px-8 py-4 text-center text-lg font-bold text-[#05060a] hover:bg-[#c4e2ff]">무료로 시작</Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {TIERS.map((gb) => {
          const best = gb === 4;
          return (
            <div key={gb} className={`reveal flex flex-col rounded-3xl border p-7 md:p-8 ${best ? "border-accent/60 bg-accent/[0.08] shadow-[0_30px_80px_-30px_rgba(139,92,246,.6)]" : "border-white/10 bg-white/[0.03]"}`}>
              <div className="flex items-center justify-between">
                <span className="text-xl font-bold">메모리 {gb} GB</span>
                {best && <span className="rounded-full bg-accent px-3 py-1 text-sm font-bold text-white">인기</span>}
              </div>
              <div className="mt-4 whitespace-nowrap text-[clamp(2.2rem,3.2vw,3rem)] font-extrabold leading-none">{(gb * (price.ramPerGbKrw + price.cpuPer100Krw)).toLocaleString()}원</div>
              <div className="mt-2 text-base text-muted">30일</div>
              <ul className="mt-7 flex-1 space-y-2.5 text-base text-white/85 sm:text-lg">
                <Check>{FIT[gb]}</Check>
                <Check>저장공간 {price.diskIncludedGb} GB</Check>
                {INCLUDED.map((x) => <Check key={x}>{x}</Check>)}
              </ul>
              <Link href={`/order?mode=pool&ram=${gb}`} className={`mt-8 rounded-full py-4 text-center text-lg font-bold ${best ? "bg-white text-[#05060a] hover:bg-white/90" : "border border-white/25 hover:bg-white hover:text-[#05060a]"}`}>선택</Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Aude Link 요금제: 무료 · 프로 두 장 */
export function LinkPlans({ cta = "/tunnels" }: { cta?: string }) {
  const free = TUNNEL_PLANS.FREE, pro = TUNNEL_PLANS.PRO;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {[{ p: free, i: 0 }, { p: pro, i: 1 }].map(({ p, i }) => (
        <div key={p.id} className={`reveal flex flex-col rounded-3xl border p-7 md:p-8 ${i ? "border-accent/60 bg-accent/[0.08]" : "border-white/10 bg-white/[0.03]"}`}>
          <div className={`text-xl font-bold ${i ? "text-accent" : "text-white/80"}`}>{p.name}</div>
          <div className="mt-3 text-5xl font-extrabold leading-none">{p.priceKrw ? `${p.priceKrw.toLocaleString()}원` : "0원"}<span className="text-lg font-normal text-muted">{p.priceKrw ? " /30일" : ""}</span></div>
          {i ? <div className="mt-2 text-base font-semibold" style={{ color: GREEN }}>호스팅 유료 요금제면 무료</div> : <div className="mt-2 text-base text-muted">계속 무료</div>}
          <ul className="mt-7 flex-1 space-y-2.5 text-base text-white/85 sm:text-lg">{p.features.map((x) => <Check key={x}>{x}</Check>)}</ul>
          <Link href={cta} className={`mt-8 rounded-full py-4 text-center text-lg font-bold ${i ? "bg-white text-[#05060a] hover:bg-white/90" : "border border-white/25 hover:bg-white hover:text-[#05060a]"}`}>{i ? "프로로 시작" : "무료로 시작"}</Link>
        </div>
      ))}
    </div>
  );
}
