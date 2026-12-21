"use client";
import { useEffect, useState } from "react";

// 지금 채팅이 실제로 하는 일만 보여 준다: 상태 보기 · 예/아니오로 켜기 · 도메인을 서버에 잇기
const STEPS: { who: "me" | "ai" | "log" | "ask"; text: string; tag?: string }[] = [
  { who: "me", tag: "서버 · 우리 마크", text: "상태 어때?" },
  { who: "log", text: "✓ 상태 확인" },
  { who: "ai", text: "꺼져 있어요. 켤까요?" },
  { who: "ask", text: "'우리 마크' 켜기" },
  { who: "log", text: "✓ 켰어요" },
  { who: "me", tag: "도메인 · myworld.kr", text: "이 도메인을 서버에 이어 줘" },
  { who: "ask", text: "myworld.kr 에 A play → 서버 주소 더하기" },
  { who: "log", text: "✓ DNS 레코드를 더했어요" },
  { who: "ai", text: "이제 play.myworld.kr 로 들어갈 수 있어요." },
];

export function AiChatDemo() {
  const [n, setN] = useState(1);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(STEPS.length); return; }
    const id = setTimeout(() => setN(n >= STEPS.length ? 1 : n + 1), n >= STEPS.length ? 3500 : STEPS[n]!.who === "log" ? 700 : 1400);
    return () => clearTimeout(id);
  }, [n]);
  return (
    <div className="flex h-[clamp(300px,54vh,540px)] flex-col justify-end gap-3 overflow-hidden p-6 text-base">
      {STEPS.slice(0, n).map((s, i) => s.who === "log" ? (
        <div key={i} className="pop-in self-start rounded-lg bg-white/5 px-3 py-1.5 font-mono text-xs text-[#6ee7a0]">{s.text}</div>
      ) : s.who === "ask" ? (
        <div key={i} className="pop-in flex max-w-[90%] items-center gap-3 self-start rounded-2xl border border-white/15 px-4 py-2.5 text-sm"><span className="min-w-0 flex-1">{s.text}</span><span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-[#05060a]">예</span></div>
      ) : (
        <div key={i} className={`pop-in flex max-w-[85%] flex-col gap-1 ${s.who === "me" ? "items-end self-end" : "self-start"}`}>
          {s.tag && <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-white/70">{s.tag}</span>}
          <div className={`rounded-2xl px-4 py-2.5 leading-relaxed ${s.who === "me" ? "bg-white/[0.12] text-white" : "bg-transparent text-white"}`}>{s.text}</div>
        </div>
      ))}
    </div>
  );
}
