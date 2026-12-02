import Link from "next/link";
import { poolPrices } from "@aude/core/pools";
import { TUNNEL_PLANS } from "@aude/core/tunnels";
import { Shell } from "@/components/Shell";

export const dynamic = "force-dynamic";
export const metadata = { title: "요금제", description: "무료 서버부터 시작하세요. 크기만 고르면 끝, 30일 단위로 결제해요." };

const TIERS = [4, 8, 16, 32];
const FIT: Record<number, string> = { 4: "친구 몇 명과 가볍게", 8: "여럿이 함께 놀기 좋아요", 16: "모드 · 큰 월드도 넉넉하게", 32: "커뮤니티 서버용" };
const GREEN = "#6ee7a0";

export default function Pricing() {
  const price = poolPrices();
  const free = TUNNEL_PLANS.FREE, pro = TUNNEL_PLANS.PRO;
  return (
    <Shell bare dark stars>
      <div className="mx-auto max-w-7xl px-5 py-16">
        <div className="text-center">
          <h1 className="fp-h-xl font-extrabold tracking-tight"><span className="text-grad">요금제</span></h1>
          <p className="mt-5 fp-lead text-muted">크기만 고르면 끝. 30일 단위로 결제해요.</p>
        </div>

        {/* 서버 (가장 크게) */}
        <section className="mt-16">
          <h2 className="fp-h font-extrabold tracking-tight">서버</h2>
          <p className="mt-3 fp-lead text-muted">메모리 크기만 고르세요. 그 안에서 서버를 여러 개 나눠 쓸 수 있어요.</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <div className="flex flex-col rounded-3xl border border-[#8fc6ff]/40 bg-[#8fc6ff]/[0.06] p-7 lg:p-8">
              <div className="text-base font-semibold text-[#8fc6ff]">무료</div>
              <div className="mt-4 whitespace-nowrap text-[clamp(1.9rem,2.6vw,2.6rem)] font-extrabold">0원</div>
              <div className="mt-1 text-sm text-muted">7일마다 연장</div>
              <ul className="mt-7 flex-1 space-y-2.5 text-[15px] text-white/80"><li>메모리 4 GB</li><li>저장공간 20 GB</li><li>서버 1개</li></ul>
              <Link href="/order?mode=free&line=MINECRAFT" className="mt-8 rounded-full bg-[#a9d4ff] py-3.5 text-center text-[15px] font-bold text-[#05060a] hover:bg-[#c4e2ff]">무료로 시작</Link>
            </div>
            {TIERS.map((gb) => (
              <div key={gb} className={`flex flex-col rounded-3xl border p-7 lg:p-8 ${gb === 4 ? "border-accent/60 bg-accent/[0.08] shadow-[0_30px_80px_-30px_rgba(139,92,246,.6)]" : "border-white/10 bg-white/[0.03]"}`}>
                <div className="flex items-center justify-between whitespace-nowrap text-base font-semibold text-white/80">메모리 {gb} GB{gb === 4 && <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-white">인기</span>}</div>
                <div className="mt-4 whitespace-nowrap text-[clamp(1.9rem,2.6vw,2.6rem)] font-extrabold">{(gb * (price.ramPerGbKrw + price.cpuPer100Krw)).toLocaleString()}원</div>
                <div className="mt-1 text-sm text-muted">30일</div>
                <ul className="mt-7 flex-1 space-y-2.5 text-[15px] text-white/80"><li>{FIT[gb]}</li><li>저장공간 {price.diskIncludedGb} GB</li><li>서버 여러 개로 나눠 쓰기</li></ul>
                <Link href={`/order?mode=pool&ram=${gb}`} className={`mt-8 rounded-full py-3.5 text-center text-[15px] font-bold ${gb === 4 ? "bg-white text-[#05060a] hover:bg-white/90" : "border border-white/20 hover:bg-white hover:text-[#05060a]"}`}>선택</Link>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm text-muted">모든 서버에 자동 백업 · 무료 주소 · AI 도우미가 들어 있어요.</p>
        </section>

        {/* Shield */}
        <section className="mt-20 grid items-center gap-8 rounded-[2rem] border border-[#6ee7a0]/30 bg-[#6ee7a0]/[0.04] p-8 md:grid-cols-[1fr_1.3fr] md:p-10">
          <div>
            <div className="flex items-center gap-3"><h2 className="text-2xl font-bold">Aude Shield</h2><span className="rounded-full bg-[#6ee7a0] px-2.5 py-0.5 text-xs font-bold text-[#05060a]">기본 포함</span></div>
            <div className="mt-4 text-4xl font-extrabold">0원</div>
            <p className="mt-2 text-sm text-muted">모든 서버에 처음부터 켜져 있어요.</p>
            <Link href="/shield" className="mt-6 inline-block text-sm text-muted hover:text-white">자세히 →</Link>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {["서버를 멈추게 하는 공격 차단", "봇 · 가짜 접속 차단", "나라 · 지역별로 막기", "공격이 오면 자동으로 강하게"].map((x) => (
              <li key={x} className="flex gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4 text-[15px] text-white/85"><span style={{ color: GREEN }}>✓</span>{x}</li>
            ))}
          </ul>
        </section>

        {/* Aude Link */}
        <div className="mt-20 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-2xl font-bold">Aude Link</h2><p className="mt-1 text-sm text-muted">내 컴퓨터에서 돌리는 서버를 주소 하나로.</p></div>
          <Link href="/link" className="text-sm text-muted hover:text-white">자세히 →</Link>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {[
            { p: free, items: [`서버 ${free.tunnels}개`, `동시 접속 ${free.players}명`, "자바 · 기타 게임", "주소:포트 형태"] },
            { p: pro, items: [`서버 ${pro.tunnels}개`, `동시 접속 ${pro.players}명`, "베드락까지 · 속도 제한 없음", "포트 없는 짧은 주소"] },
          ].map(({ p, items }, i) => (
            <div key={p.id} className={`flex flex-col rounded-3xl border p-7 ${i ? "border-accent/50 bg-accent/[0.07]" : "border-white/10 bg-white/[0.03]"}`}>
              <div className={`text-sm font-bold ${i ? "text-accent" : "text-white/70"}`}>{p.name}</div>
              <div className="mt-2 text-3xl font-extrabold">{p.priceKrw ? `${p.priceKrw.toLocaleString()}원` : "0원"}<span className="text-sm font-normal text-muted">{p.priceKrw ? " / 30일" : ""}</span></div>
              <ul className="mt-5 flex-1 space-y-2 text-sm text-white/80">{items.map((x) => <li key={x} className="flex gap-2"><span style={{ color: GREEN }}>✓</span>{x}</li>)}</ul>
              <Link href="/tunnels" className={`mt-6 rounded-full py-2.5 text-center text-sm font-semibold ${i ? "bg-white text-[#05060a]" : "border border-white/20 hover:bg-white hover:text-[#05060a]"}`}>{i ? "프로로 시작" : "무료로 시작"}</Link>
            </div>
          ))}
        </div>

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
      </div>
    </Shell>
  );
}
