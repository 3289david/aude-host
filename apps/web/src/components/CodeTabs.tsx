"use client";
import { useState } from "react";
import { Copy, cx } from "./ui";

/** 언어별 예시 코드 (고른 언어는 페이지 안에서 함께 바뀐다) */
export function CodeTabs({ tabs }: { tabs: [label: string, code: string][] }) {
  const [i, setI] = useState(0);
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-[#07080d]">
      <div className="flex items-center justify-between border-b border-line px-2">
        <div className="flex">{tabs.map(([l], j) => <button key={l} onClick={() => setI(j)} className={cx("px-3 py-2 text-xs font-semibold", i === j ? "border-b-2 border-accent text-white" : "text-muted hover:text-white")}>{l}</button>)}</div>
        <span className="pr-2"><Copy text={tabs[i]![1]} /></span>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed text-[#d7dae6]">{tabs[i]![1]}</pre>
    </div>
  );
}
