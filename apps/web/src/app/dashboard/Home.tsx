"use client";
import { useEffect, useState } from "react";
import { cx } from "@/components/ui";
import { Assistant } from "./Assistant";
import { Dashboard } from "./Dashboard";

const KEY = "aude_dash_mode";

/** 대시보드: AI 채팅이 기본, 직접 관리로 바꿀 수 있다 (고른 것을 기억한다) */
export function Home({ name }: { name: string }) {
  const [mode, setMode] = useState<"ai" | "manual">("ai");
  useEffect(() => { if (localStorage.getItem(KEY) === "manual") setMode("manual"); }, []);
  const pick = (m: "ai" | "manual") => { setMode(m); localStorage.setItem(KEY, m); };
  return (
    <div className="space-y-6">
      <div className="flex justify-center">
        <div className="flex rounded-full border border-line bg-white/[0.03] p-1 text-sm">
          {([["ai", "AI에게 맡기기"], ["manual", "직접 관리"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => pick(k)} className={cx("rounded-full px-4 py-1.5 font-semibold transition", mode === k ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{l}</button>
          ))}
        </div>
      </div>
      {mode === "ai" ? <Assistant name={name} /> : <Dashboard name={name} />}
    </div>
  );
}
