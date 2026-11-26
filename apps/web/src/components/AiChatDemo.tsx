"use client";
import { useEffect, useState } from "react";

const STEPS: { who: "me" | "ai" | "log"; text: string }[] = [
  { who: "me", text: "마인크래프트 1.21 서버 만들고, 친구 3명 OP 줘" },
  { who: "ai", text: "좋아요. Paper 1.21 서버를 만드는 중이에요." },
  { who: "log", text: "✓ 서버 생성 완료 · RAM 4GB · 디스크 20GB" },
  { who: "log", text: "✓ Paper 1.21 설치 · 포트 25565 열기" },
  { who: "log", text: "✓ 친구 3명 OP 권한 부여" },
  { who: "ai", text: "끝났어요! 주소는 myworld.mine.pub 입니다." },
  { who: "me", text: "디스코드 봇도 GitHub에서 배포해줘" },
  { who: "ai", text: "저장소를 받아 빌드하고 24시간 실행할게요. 위험한 작업은 먼저 물어볼게요." },
  { who: "log", text: "✓ npm install · 빌드 · 봇 온라인" },
];

export function AiChatDemo() {
  const [n, setN] = useState(1);
  useEffect(() => {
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
