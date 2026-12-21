"use client";
import { useEffect, useState } from "react";
import { Assistant } from "./Assistant";
import { Dashboard } from "./Dashboard";

const KEY = "aude_dash_mode";

/** 대시보드: AI 채팅이 기본, 직접 관리로 바꿀 수 있다 (고른 것을 기억한다) */
export function Home({ name }: { name: string }) {
  const [mode, setMode] = useState<"ai" | "manual">("ai");
  useEffect(() => { if (localStorage.getItem(KEY) === "manual") setMode("manual"); }, []);
  const pick = (m: "ai" | "manual") => { setMode(m); localStorage.setItem(KEY, m); };
  return (
    <div>
      <div className="-mt-4 mb-1 flex justify-end md:-mt-6">
        <button onClick={() => pick(mode === "ai" ? "manual" : "ai")} className="text-sm text-muted hover:text-white">{mode === "ai" ? "직접 관리 →" : "← AI 채팅"}</button>
      </div>
      {mode === "ai" ? <Assistant name={name} /> : <Dashboard name={name} />}
    </div>
  );
}
