"use client";
import { useEffect, useState } from "react";

const TOTAL = 8;
const LAYOUTS: { name: string; gb: number; color: string }[][] = [
  [{ name: "마인크래프트", gb: 4, color: "#ff6a1a" }, { name: "디스코드 봇", gb: 1, color: "#5865F2" }, { name: "웹사이트", gb: 2, color: "#1f9d5c" }],
  [{ name: "마인크래프트", gb: 2, color: "#ff6a1a" }, { name: "디스코드 봇", gb: 2, color: "#5865F2" }, { name: "텔레그램 봇", gb: 1, color: "#229ED9" }, { name: "웹사이트", gb: 2, color: "#1f9d5c" }],
  [{ name: "마인크래프트", gb: 6, color: "#ff6a1a" }, { name: "디스코드 봇", gb: 1, color: "#5865F2" }],
];

export function PoolDemo() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((v) => (v + 1) % LAYOUTS.length), 3200);
    return () => clearInterval(id);
  }, []);
  const layout = LAYOUTS[i]!;
  const used = layout.reduce((a, b) => a + b.gb, 0);
  return (
    <div className="rounded-3xl border border-line bg-panel p-6 shadow-[0_30px_80px_-40px_rgba(0,0,0,.35)] md:p-8">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold text-muted">내 사양 · RAM</span>
        <span className="text-3xl font-extrabold">{TOTAL} GB</span>
      </div>
      <div className="mt-4 flex h-16 gap-1.5 overflow-hidden rounded-2xl bg-panel2 p-1.5">
        {layout.map((s) => (
          <div key={s.name} className="grid place-items-center overflow-hidden rounded-xl text-sm font-bold text-white transition-all duration-700 ease-out" style={{ width: `${(s.gb / TOTAL) * 100}%`, background: s.color }}>
            <span className="whitespace-nowrap">{s.gb}GB</span>
          </div>
        ))}
        <div className="min-w-0 flex-1 rounded-xl border-2 border-dashed border-line transition-all duration-700" />
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {layout.map((s) => (
          <li key={s.name} className="flex items-center gap-2"><i className="h-3 w-3 shrink-0 rounded-full" style={{ background: s.color }} /><span className="truncate">{s.name}</span><b className="ml-auto">{s.gb}GB</b></li>
        ))}
        <li className="flex items-center gap-2 text-muted"><i className="h-3 w-3 shrink-0 rounded-full border-2 border-dashed border-line" /><span>남음</span><b className="ml-auto">{TOTAL - used}GB</b></li>
      </ul>
      <p className="mt-4 text-sm text-muted">서버를 만들 때마다, 또는 나중에 언제든 크기를 다시 나눌 수 있어요.</p>
      <div className="mt-5 grid grid-cols-3 gap-3 text-center text-sm">
        {[["RAM", "8 GB"], ["디스크", "20 GB"], ["CPU", "400%"]].map(([a, b]) => (
          <div key={a} className="rounded-xl bg-bg p-3"><div className="text-xs text-muted">{a}</div><div className="font-bold">{b}</div></div>
        ))}
      </div>
    </div>
  );
}
