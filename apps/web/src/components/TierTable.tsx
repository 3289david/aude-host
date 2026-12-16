"use client";
import Link from "next/link";
import { cx } from "@/components/ui";
import type { Tier } from "@/lib/plans";

const size = (mb: number) => (mb >= 1024 ? `${+(mb / 1024).toFixed(1)} GB` : `${mb} MB`);
const core = (pct: number) => `${+(pct / 100).toFixed(2)} 코어`;

/**
 * 요금제 표 (AWS 처럼 세로로 한 줄씩). 주문 화면에서는 고르는 표(selected · onPick),
 * 요금제 화면에서는 줄마다 주문으로 가는 링크(hrefOf).
 * price(t) 를 주면 그 값을 가격 칸에 쓴다 (업그레이드 차액 등).
 */
export function TierTable({ tiers, selected, onPick, hrefOf, disabled, badge, price }: {
  tiers: Tier[]; selected?: number; onPick?: (t: Tier) => void; hrefOf?: (t: Tier) => string;
  disabled?: (t: Tier) => boolean; badge?: (t: Tier) => string | null; price?: (t: Tier) => React.ReactNode;
}) {
  return (
    <div className="@container overflow-hidden rounded-3xl border border-line">
      {/* 머리줄 (넓은 화면) */}
      <div className="hidden grid-cols-[2rem_1.3fr_1fr_1fr_1fr_1.8fr_1.2fr] gap-3 whitespace-nowrap border-b border-line bg-white/[0.04] px-5 py-3 text-xs font-semibold tracking-wide text-muted @2xl:grid">
        <span /><span>요금제</span><span>메모리</span><span>CPU</span><span>저장공간</span><span>이런 분께</span><span className="text-right">30일</span>
      </div>
      <div className="divide-y divide-line">
        {tiers.map((t) => {
          const off = disabled?.(t) ?? false;
          const on = selected === t.memoryMb && !off;
          const b = badge?.(t) ?? (t.best ? "추천" : null);
          const body = (
            <>
              {/* 고르는 표시 */}
              <span className={cx("hidden h-4 w-4 rounded-full border-2 @2xl:block", on ? "border-accent bg-accent shadow-[inset_0_0_0_3px_#0b0d14]" : "border-white/30")} />
              <span className="col-start-1 row-start-1 flex items-center gap-2 @2xl:col-auto @2xl:row-auto">
                <b className="text-base">{t.name}</b><span className="text-white/70 @2xl:hidden">{size(t.memoryMb)}</span>
                {b && <span className={cx("rounded-full px-2 py-0.5 text-[10px] font-bold", b === "지금" ? "bg-white/15" : "bg-accent text-white")}>{b}</span>}
              </span>
              <span className="hidden @2xl:block">{size(t.memoryMb)}</span>
              <span className="hidden text-white/80 @2xl:block">{core(t.cpuPercent)}</span>
              <span className="hidden text-white/80 @2xl:block">{size(t.diskMb)}</span>
              <span className="col-span-2 row-start-2 text-xs text-muted @2xl:col-span-1 @2xl:row-auto @2xl:text-sm">{t.fit}<span className="@2xl:hidden"> · {core(t.cpuPercent)} · 저장 {size(t.diskMb)}</span></span>
              <span className="col-start-2 row-start-1 text-right font-extrabold @2xl:col-auto @2xl:row-auto">{off ? <span className="font-normal text-muted">-</span> : price ? price(t) : <>{t.priceKrw.toLocaleString()}원</>}</span>
            </>
          );
          const cls = cx(
            "grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-5 py-3.5 text-left text-sm transition @2xl:whitespace-nowrap @2xl:grid-cols-[2rem_1.3fr_1fr_1fr_1fr_1.8fr_1.2fr] @2xl:gap-3",
            on ? "bg-accent/10" : "hover:bg-white/[0.03]", off && "cursor-default opacity-35",
          );
          return hrefOf
            ? <Link key={t.id} href={hrefOf(t)} className={cls}>{body}</Link>
            : <button key={t.id} type="button" aria-pressed={on} disabled={off} onClick={() => onPick?.(t)} className={cls}>{body}</button>;
        })}
      </div>
    </div>
  );
}
