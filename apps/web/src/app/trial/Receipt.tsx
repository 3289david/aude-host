"use client";
import { useState } from "react";
import { cx } from "@/components/ui";

export type Kind = { id: string; name: string; item: string; sizes: { ram: string; fit: string; krw: number }[] };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const chip = (on: boolean) => cx("rounded-full border px-4 py-2 text-sm font-semibold transition", on ? "border-accent bg-accent text-white" : "border-line text-white/70 hover:border-white/40 hover:text-white");
const EDGE = `polygon(0 0,100% 0,${Array.from({ length: 21 }, (_, i) => `${100 - i * 5}% ${i % 2 ? "100%" : "calc(100% - 12px)"}`).join(",")})`;

/** 고른 서버의 첫 달 요금을 영수증으로 보여 준다 */
export function Receipt({ kinds }: { kinds: Kind[] }) {
  const [k, setK] = useState(0), [n, setN] = useState<number | null>(null);
  const kind = kinds[k]!, size = kind.sizes[n ?? kind.sizes.length - 1]!;
  return (
    <div>
      <div role="group" aria-label="서버 종류" className="flex flex-wrap gap-2">{kinds.map((x, i) => <button key={x.id} type="button" aria-pressed={i === k} onClick={() => { setK(i); setN(null); }} className={chip(i === k)}>{x.name}</button>)}</div>
      <div role="group" aria-label="서버 크기" className="mt-2 flex flex-wrap gap-2">{kind.sizes.map((x) => <button key={x.ram} type="button" aria-pressed={x === size} onClick={() => setN(kind.sizes.indexOf(x))} className={cx("rounded-full px-3 py-1.5 text-sm transition", x === size ? "bg-white/15 font-bold text-white" : "text-muted hover:text-white")}>{x.ram}</button>)}</div>
      <div className="mt-6">
        <div className="h-4 rounded-full bg-accent/70" />
        <div key={`${k}-${size.ram}`} className="fade-up mx-4 -mt-2 bg-[#fffdf6] px-6 pb-10 pt-8 text-[#22163f] sm:mx-6 sm:px-8" style={{ clipPath: EDGE }} aria-live="polite">
          <p className="text-center text-lg font-extrabold">Audest 첫 달 요금</p>
          <div className="my-4 border-t-2 border-dashed border-[#22163f]/30" />
          <dl className="space-y-3">
            <div className="flex items-start justify-between gap-4"><dt className="break-keep">{kind.item} 1개월<span className="block text-sm opacity-60">램 {size.ram} · {size.fit}</span></dt><dd className="shrink-0">{won(size.krw)}</dd></div>
            <div className="flex justify-between gap-4"><dt>서버 공격 차단</dt><dd>0원</dd></div>
            <div className="flex justify-between gap-4 font-bold text-[#6a45e8]"><dt>미리 가입 혜택</dt><dd>-{won(size.krw)}</dd></div>
          </dl>
          <div className="my-4 border-t-2 border-dashed border-[#22163f]/30" />
          <div className="flex items-center justify-between"><span className="text-lg font-extrabold">낼 돈</span><span className="text-6xl font-extrabold tracking-tight text-[#6a45e8] sm:text-7xl">0원</span></div>
        </div>
      </div>
    </div>
  );
}
