"use client";
import { useState } from "react";
import { GB, monthlyCost, STORAGE_PRICE } from "@aude/core/s3/price";

const STEPS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000];
const name = (gb: number) => (gb >= 1000 ? `${(gb / 1000).toLocaleString()}TB` : `${gb}GB`);
/** 요금과 계산기 */
export function Price() {
  const [i, setI] = useState(4), gb = STEPS[i]!;
  return (
    <section id="price" className="grid scroll-mt-24 items-center gap-8 rounded-3xl border border-accent/30 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(139,92,246,.2),transparent)] p-8 lg:grid-cols-2">
      <div><h2 className="text-2xl font-extrabold">1GB에 한 달 {STORAGE_PRICE.perGb}원이에요</h2><p className="mt-2 text-muted">{STORAGE_PRICE.freeGb}GB까지 무료예요. 받기와 요청은 돈을 받지 않아요.</p></div>
      <div>
        <div className="flex items-baseline justify-between"><span className="text-lg font-bold">{name(gb)}</span><span className="text-3xl font-extrabold tabular-nums">{Math.round(monthlyCost(gb * GB)).toLocaleString()}원<span className="text-base font-semibold text-muted"> / 월</span></span></div>
        <input type="range" min={0} max={STEPS.length - 1} value={i} onChange={(e) => setI(Number(e.target.value))} aria-label="저장할 용량" aria-valuetext={name(gb)} className="mt-4 w-full accent-[#8b6bff]" />
      </div>
    </section>
  );
}
