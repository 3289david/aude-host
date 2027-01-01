"use client";
import Link from "next/link";
import { useState } from "react";
import { tiersFor, GROUPS, type Group } from "@/lib/plans";
import { TierTable } from "@/components/TierTable";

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
export function ServerPlans({ early }: { /** 체험 기간: 서버를 아직 만들 수 없다 */ early?: boolean }) {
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
        <ul className="grid flex-1 grid-cols-1 gap-x-6 gap-y-2 text-base text-white/85 sm:grid-cols-3 sm:text-lg">
          <Check>마크 2GB · 2코어 1개</Check><Check>또는 봇 · 웹 · DB 512MB 2개</Check><Check>무료 웹호스팅</Check>
          {INCLUDED.map((x) => <Check key={x}>{x}</Check>)}
        </ul>
        <Link href={early ? "/trial" : "/order?mode=free&line=MINECRAFT"} className="rounded-full bg-[#a9d4ff] px-8 py-4 text-center text-lg font-bold text-[#05060a] hover:bg-[#c4e2ff]">{early ? "미리 가입하기" : "무료로 시작"}</Link>
      </div>

      {/* 종류 고르기 */}
      <div className="flex flex-wrap gap-2">
        {GROUPS.map((g) => (
          <button key={g.id} type="button" onClick={() => setGroup(g.id)}
            className={`rounded-full px-5 py-2.5 text-sm font-semibold transition ${group === g.id ? "bg-white text-[#05060a]" : "border border-white/15 text-muted hover:text-white"}`}>{g.name}</button>
        ))}
      </div>

      {/* 크기 · 가격: AWS 처럼 세로 표 */}
      <TierTable tiers={tiers} hrefOf={(x) => `/order?mode=pool&line=${FIRST[group]}&ram=${x.memoryMb / 1024}&step=name`} />
      {/* 모든 요금제에 들어 있는 것 */}
      <div className="rounded-3xl border border-line bg-white/[0.02] p-5">
        <div className="mb-3 text-sm font-bold text-muted">모든 요금제에 포함</div>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {[["트래픽", "무제한"], ["저장공간", group === "db" ? "표에 적힌 만큼" : "20GB · 100GB 까지 무료 추가"], ["포트", "서버마다 100개"], ["접속 주소", "서버마다 10개"], ["백업", "서버마다 10개"], ["공격 차단", "기본 포함"], ["기간", "30일 · 자동 결제 없음"], ["구매", "여러 개 가능"]].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-white/[0.03] px-4 py-3"><div className="text-xs text-muted">{k}</div><div className="mt-0.5 font-semibold">{v}</div></div>
          ))}
        </div>
      </div>
    </div>
  );
}
