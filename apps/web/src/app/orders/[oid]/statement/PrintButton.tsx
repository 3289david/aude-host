"use client";
export function PrintButton() {
  return <button onClick={() => window.print()} className="rounded-full bg-[#1c1c1a] px-5 py-2.5 text-sm font-bold text-white">인쇄 · PDF 저장</button>;
}
