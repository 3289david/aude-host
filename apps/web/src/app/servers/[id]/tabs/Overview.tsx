"use client";
import { useEffect, useState } from "react";
import { api, mb } from "@/lib/api";
import type { LiveStats, Usage } from "./Console";
import { Workbench } from "./Workbench";
import type { TabProps } from "../types";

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


  /** 숫자를 몰라도 알 수 있게 */
  const feel = (p: number) => (p > 90 ? "매우 높음" : p > 70 ? "높음" : "정상");
  const room = (p: number) => (p > 90 ? "거의 참" : p > 70 ? "부족" : "여유");
  const pct = (v: number, m: number) => (m > 0 ? Math.min(100, (v / m) * 100) : 0);
  const usage: Usage[] = [
    // 크게는 쉬운 말, 작게는 숫자
    ...([
      ["CPU", live.cpu, s.limits.cpuPercent, feel, (n: number) => `${n.toFixed(0)}%`],
      ["메모리", live.memoryMb, s.limits.memoryMb, feel, mb],
      ["저장공간", live.diskMb, s.limits.diskMb, room, mb],
    ] as [string, number | undefined, number, (p: number) => string, (n: number) => string][]).map(([label, v, max, word, unit]) => {
      const p = pct(v ?? 0, max), off = label !== "저장공간" && live.state !== "running";
      return { label, value: v === undefined ? "확인 중" : off ? "꺼짐" : word(p), sub: v === undefined ? `최대 ${unit(max)}` : `${unit(v)} / ${unit(max)}`, pct: p, tone: p > 90 ? "text-bad" : p > 70 ? "text-warn" : undefined };
    }),
  ];

  return (
    <Workbench s={s} state={live.state} load={usage} startAi={startAi} onStats={(x) => setLive((p) => ({ ...p, ...x }))} />
  );
}
