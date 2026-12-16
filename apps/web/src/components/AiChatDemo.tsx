"use client";
import { useEffect, useState } from "react";

const STEPS: { who: "me" | "ai" | "log"; text: string }[] = [
  { who: "me", text: "마인크래프트 1.21 서버 만들고, 친구 3명 OP 줘" },
  { who: "ai", text: "좋아요. 마크 서버를 만드는 중이에요." },
  { who: "log", text: "✓ 서버를 만들었어요 · 램 4GB" },
  { who: "log", text: "✓ 마크 1.21 설치 완료" },
  { who: "log", text: "✓ 친구 3명에게 관리자 권한" },
  { who: "ai", text: "끝났어요! 주소는 myworld.mine.pub 이에요." },
  { who: "me", text: "디스코드 봇도 24시간 켜 줘" },
  { who: "ai", text: "봇 파일을 올려 두고 24시간 켜 둘게요. 위험한 작업은 먼저 물어볼게요." },
  { who: "log", text: "✓ 봇이 켜졌어요" },
];

export function AiChatDemo() {
  const [n, setN] = useState(1);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(STEPS.length); return; }
    const id = setTimeout(() => setN(n >= STEPS.length ? 1 : n + 1), n >= STEPS.length ? 3500 : STEPS[n].who === "log" ? 700 : 1400);
    return () => clearTimeout(id);
  }, [n]);
  return (
    <div className="flex h-[clamp(300px,54vh,540px)] flex-col justify-end gap-3 overflow-hidden p-6 text-base">
      {STEPS.slice(0, n).map((s, i) => s.who === "log" ? (
        <div key={i} className="pop-in self-start rounded-lg bg-white/5 px-3 py-1.5 font-mono text-xs text-[#6ee7a0]">{s.text}</div>
      ) : (
        <div key={i} className={`pop-in max-w-[85%] rounded-2xl px-4 py-2.5 leading-relaxed ${s.who === "me" ? "self-end bg-accent text-white" : "self-start bg-white/10 text-white"}`}>{s.text}</div>
      ))}
    </div>
  );
}
