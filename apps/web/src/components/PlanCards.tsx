"use client";
import Link from "next/link";
import { useState } from "react";
import { tiersFor, GROUPS, type Group } from "@/lib/plans";

/** 모든 요금제에 들어 있는 것 */
const INCLUDED = ["자동 백업", "무료 주소", "AI 도우미"];
const GREEN = "#6ee7a0";
/** 묶음마다 주문 화면에서 먼저 골라 둘 종류 */
const FIRST: Record<Group, string> = { game: "MINECRAFT", light: "DISCORD_BOT", db: "DATABASE", vps: "GENERAL" };
const gbOf = (mb: number) => (mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`);

function Check({ children }: { children: React.ReactNode }) {
  return <li className="flex items-center gap-2.5 whitespace-nowrap"><span style={{ color: GREEN }}>✓</span>{children}</li>;
}

/** 서버 요금제: 무료는 넓은 띠, 유료는 종류(앱)를 고르면 그 종류의 크기 · 가격 */
export function ServerPlans() {
  const [group, setGroup] = useState<Group>("game");
  const tiers = tiersFor(FIRST[group]);
  return (
    <div className="space-y-6">
      <div className="reveal flex flex-col gap-5 rounded-3xl border border-[#8fc6ff]/40 bg-[#8fc6ff]/[0.06] p-7 md:flex-row md:items-center md:p-8">
        <div className="md:w-56">
          <div className="text-lg font-bold text-[#8fc6ff]">무료</div>
          <div className="mt-1 text-5xl font-extrabold">0원</div>
          <div className="mt-1 text-base text-muted">7일마다 연장</div>
        </div>
        <ul className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 text-base text-white/85 sm:grid-cols-3 sm:text-lg">
          <Check>마크 4GB · 4코어</Check><Check>봇 · 웹 · DB 1GB · 1코어</Check><Check>서버 1개</Check>
          {INCLUDED.map((x) => <Check key={x}>{x}</Check>)}
        </ul>
        <Link href="/order?mode=free&line=MINECRAFT" className="rounded-full bg-[#a9d4ff] px-8 py-4 text-center text-lg font-bold text-[#05060a] hover:bg-[#c4e2ff]">무료로 시작</Link>
      </div>

      {/* 종류 고르기 */}
      <div className="flex flex-wrap gap-2">
        {GROUPS.map((g) => (
          <button key={g.id} type="button" onClick={() => setGroup(g.id)}
            className={`rounded-full px-5 py-2.5 text-sm font-semibold transition ${group === g.id ? "bg-white text-[#05060a]" : "border border-white/15 text-muted hover:text-white"}`}>{g.name}</button>
        ))}
      </div>

      {/* 크기 · 가격: 촘촘하게 한눈에 */}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
        {tiers.map((x) => (
          <Link key={x.id} href={`/order?mode=pool&line=${FIRST[group]}&ram=${x.memoryMb / 1024}`}
            className={`group flex flex-col rounded-3xl border p-5 transition hover:-translate-y-0.5 md:p-6 ${x.best ? "border-accent/60 bg-accent/[0.08]" : "border-white/10 bg-white/[0.03] hover:border-white/25"}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-2xl font-extrabold">{gbOf(x.memoryMb)}<span className="ml-2 text-xs font-semibold text-accent">{x.name}</span></span>
              {x.best && <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-white">인기</span>}
            </div>
            <div className="mt-1 text-sm text-muted">{x.fit}</div>
            <div className="mt-3 whitespace-nowrap text-2xl font-extrabold">{x.priceKrw.toLocaleString()}원<span className="ml-1 text-sm font-normal text-muted">/30일</span></div>
            <div className="mt-2 text-xs text-white/60">저장공간 {gbOf(x.diskMb)}</div>
          </Link>
        ))}
      </div>
      <p className="text-center text-sm text-muted">모든 서버에 {INCLUDED.join(" · ")} · 공격 차단 포함 · 여러 개 구매 가능</p>
    </div>
  );
}
