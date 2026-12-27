"use client";
import { useEffect, useState } from "react";
import { api, mb } from "@/lib/api";
import type { LiveStats } from "./Console";
import { Workbench } from "./Workbench";
import type { TabProps } from "../types";

const STATE: Record<string, string> = { running: "켜져 있음", starting: "켜는 중", stopping: "끄는 중", offline: "꺼져 있음", unknown: "확인 안 됨" };

export function Overview({ s, startAi }: TabProps & { startAi?: boolean }) {
  const [live, setLive] = useState<Partial<LiveStats>>({});

  // LXC 는 웹소켓 통계가 없어 주기적으로 조회
  // 게임 패널 서버는 콘솔 연결로 상태가 오지만, 처음 한 번은 직접 물어본다
  useEffect(() => {
    if (s.backend === "LXC") return;
    api<{ state: string; cpuPercent: number; memoryMb: number; diskMb: number }>(`/api/servers/${s.id}/resources`)
      .then((r) => setLive((p) => ({ state: p.state ?? r.state, cpu: p.cpu ?? r.cpuPercent, memoryMb: p.memoryMb ?? r.memoryMb, diskMb: p.diskMb ?? r.diskMb })))
      .catch(() => setLive((p) => ({ ...p, state: p.state ?? "unknown" })));
  }, [s.id, s.backend]);
  useEffect(() => {
    if (s.backend !== "LXC") return;
    const tick = async () => {
      try {
        const r = await api<{ state: string; cpuPercent: number; memoryMb: number; diskMb: number; netRxBytes: number; netTxBytes: number }>(`/api/servers/${s.id}/resources`);
        setLive({ state: r.state, cpu: r.cpuPercent, memoryMb: r.memoryMb, diskMb: r.diskMb, netRx: r.netRxBytes, netTx: r.netTxBytes });
      } catch { setLive((p) => ({ ...p, state: "unknown" })); }
    };
    void tick();
    const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, [s.id, s.backend]);


  const pct = (v: number, m: number) => (m > 0 ? Math.min(100, (v / m) * 100) : 0);
  const tiles: { label: string; value: string; sub: string; pct?: number; tone?: string }[] = [
    { label: "상태", value: STATE[live.state ?? ""] ?? "확인 중", sub: live.uptimeMs ? `${Math.floor(live.uptimeMs / 3600000)}시간째 켜져 있어요` : "", tone: live.state === "running" ? "text-ok" : live.state === "starting" || live.state === "stopping" ? "text-warn" : "text-white/70" },
    { label: "CPU", value: `${(live.cpu ?? 0).toFixed(0)}%`, sub: `최대 ${s.limits.cpuPercent}%`, pct: pct(live.cpu ?? 0, s.limits.cpuPercent) },
    { label: "메모리", value: mb(live.memoryMb ?? 0), sub: `${mb(s.limits.memoryMb)} 중`, pct: pct(live.memoryMb ?? 0, s.limits.memoryMb) },
    { label: "저장공간", value: mb(live.diskMb ?? 0), sub: `${mb(s.limits.diskMb)} 중`, pct: pct(live.diskMb ?? 0, s.limits.diskMb) },
  ];

  return (
    <div className="space-y-3 md:space-y-4">
      {/* 지금 상태: 휴대폰에서도 한 줄에 4칸 */}
      {/* 휴대폰: 한 줄 요약 */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-white/[0.02] px-3 py-2 text-xs sm:hidden">
        {tiles.slice(1).map((t) => (
          <span key={t.label} className="flex min-w-0 items-center gap-1.5"><i className={`h-1.5 w-1.5 shrink-0 rounded-full ${(t.pct ?? 0) > 90 ? "bg-bad" : (t.pct ?? 0) > 70 ? "bg-warn" : "bg-accent"}`} /><span className="text-muted">{t.label}</span><b className="truncate">{t.value}</b></span>
        ))}
      </div>
      <div className="hidden grid-cols-4 gap-2 sm:grid md:gap-3">
        {tiles.map((t) => (
          <div key={t.label} className="min-w-0 rounded-2xl border border-line bg-white/[0.02] px-2.5 py-2 md:px-4 md:py-3">
            <div className="truncate text-[11px] text-muted md:text-xs">{t.label}</div>
            <div className={`mt-0.5 truncate text-sm font-extrabold md:text-lg ${t.tone ?? ""}`}>{t.value}</div>
            {t.pct !== undefined
              ? <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10 md:h-1.5"><div className={`h-full rounded-full transition-[width] duration-700 ${t.pct > 90 ? "bg-bad" : t.pct > 70 ? "bg-warn" : "bg-accent"}`} style={{ width: `${t.pct}%` }} /></div>
              : <div className="mt-1.5 h-1 md:h-1.5" />}
            <div className="mt-1 hidden truncate text-xs text-muted md:block">{t.sub || "\u00a0"}</div>
          </div>
        ))}
      </div>

      <Workbench s={s} startAi={startAi} onStats={(x) => setLive((p) => ({ ...p, ...x }))} />

    </div>
  );
}
