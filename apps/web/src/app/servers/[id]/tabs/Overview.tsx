"use client";
import { useEffect, useState } from "react";
import { api, mb } from "@/lib/api";
import { cx } from "@/components/ui";
import type { LiveStats } from "./Console";
import { Workbench } from "./Workbench";
import type { TabProps } from "../types";

/** 콘솔 탭: 위에 사용량 한 줄, 아래 콘솔. 켜기 · 주소는 화면 맨 위에 있다 */
export function Overview({ s, startAi }: TabProps & { startAi?: boolean; state?: string | null; onPower?: () => void }) {
  const [live, setLive] = useState<Partial<LiveStats>>({});

  // 게임 패널은 콘솔 연결로 오고, 리눅스 서버와 처음 한 번은 직접 물어본다
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await api<{ cpuPercent: number; memoryMb: number; diskMb: number }>(`/api/servers/${s.id}/resources`);
        if (!stop) setLive((p) => ({ ...p, cpu: r.cpuPercent, memoryMb: r.memoryMb, diskMb: r.diskMb }));
      } catch { /* 맨 위에서 상태를 보여 준다 */ }
    };
    void tick();
    const t = setInterval(tick, s.backend === "LXC" ? 5000 : 60_000);
    return () => { stop = true; clearInterval(t); };
  }, [s.id, s.backend]);

  const pct = (v: number, m: number) => (m > 0 ? Math.min(100, (v / m) * 100) : 0);
  const meters = [
    { label: "CPU", value: `${(live.cpu ?? 0).toFixed(0)}%`, max: `${s.limits.cpuPercent}%`, p: pct(live.cpu ?? 0, s.limits.cpuPercent) },
    { label: "메모리", value: mb(live.memoryMb ?? 0), max: mb(s.limits.memoryMb), p: pct(live.memoryMb ?? 0, s.limits.memoryMb) },
    { label: "저장공간", value: mb(live.diskMb ?? 0), max: mb(s.limits.diskMb), p: pct(live.diskMb ?? 0, s.limits.diskMb) },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {meters.map((m) => (
          <div key={m.label} className="flex items-center gap-4 rounded-2xl border border-line bg-white/[0.02] px-4 py-3">
            <Ring p={m.p} />
            <div className="min-w-0">
              <div className="text-xs text-muted">{m.label}</div>
              <div className="truncate font-bold">{m.value} <span className="text-xs font-normal text-muted">/ {m.max}</span></div>
            </div>
          </div>
        ))}
      </div>
      <Workbench s={s} startAi={startAi} onStats={(x) => setLive((p) => ({ ...p, ...x }))} />
    </div>
  );
}

/** 작은 동그라미 게이지 */
function Ring({ p }: { p: number }) {
  const r = 16, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 40 40" className="h-11 w-11 shrink-0 -rotate-90" aria-hidden>
      <circle cx="20" cy="20" r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="4" />
      <circle cx="20" cy="20" r={r} fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - p / 100)}
        className={cx("transition-[stroke-dashoffset] duration-700", p > 90 ? "stroke-bad" : p > 75 ? "stroke-warn" : "stroke-accent")} />
    </svg>
  );
}
