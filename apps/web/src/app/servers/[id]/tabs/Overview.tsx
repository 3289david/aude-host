"use client";
import { useEffect, useState } from "react";
import { api, mb, bytes } from "@/lib/api";
import { Card, Meter, Sparkline, useApi } from "@/components/ui";
import type { LiveStats } from "./Console";
import { Workbench } from "./Workbench";
import type { TabProps } from "../types";

type Metrics = { samples: { cpu: number; memoryMb: number; diskMb: number; at: string }[] };

const STATE: Record<string, string> = { running: "켜져 있음", starting: "켜는 중", stopping: "끄는 중", offline: "꺼져 있음" };

export function Overview({ s, startAi }: TabProps & { startAi?: boolean }) {
  const [live, setLive] = useState<Partial<LiveStats>>({});
  const metrics = useApi<Metrics>(`/api/servers/${s.id}/metrics?hours=24`);

  // LXC 는 웹소켓 통계가 없어 주기적으로 조회
  useEffect(() => {
    if (s.backend !== "LXC") return;
    const tick = async () => {
      try {
        const r = await api<{ state: string; cpuPercent: number; memoryMb: number; diskMb: number; netRxBytes: number; netTxBytes: number }>(`/api/servers/${s.id}/resources`);
        setLive({ state: r.state, cpu: r.cpuPercent, memoryMb: r.memoryMb, diskMb: r.diskMb, netRx: r.netRxBytes, netTx: r.netTxBytes });
      } catch { /* 노드 일시 오류 */ }
    };
    void tick();
    const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, [s.id, s.backend]);

  const samples = metrics.data?.samples ?? [];

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        <Workbench s={s} startAi={startAi} onStats={(x) => setLive((p) => ({ ...p, ...x }))} />
      </div>
      <div className="space-y-5">
        <Card title="지금 상태">
          <div className="space-y-4">
            <div className="text-sm"><b>{STATE[live.state ?? ""] ?? live.state ?? "-"}</b>{live.uptimeMs ? <span className="text-muted"> · 가동 {Math.floor(live.uptimeMs / 3600000)}시간</span> : null}</div>
            <Meter label="CPU" value={live.cpu ?? 0} max={s.limits.cpuPercent} unit={(n) => `${n.toFixed(0)}%`} />
            <Meter label="메모리" value={live.memoryMb ?? 0} max={s.limits.memoryMb} unit={mb} />
            <Meter label="디스크" value={live.diskMb ?? 0} max={s.limits.diskMb} unit={mb} />
            <div className="text-xs text-muted">네트워크 받음 {bytes(live.netRx ?? 0)} · 보냄 {bytes(live.netTx ?? 0)}</div>
            {samples.length > 1 && (
              <div className="space-y-2 border-t border-line pt-4">
                <div className="text-xs text-muted">최근 24시간</div>
                <div><div className="mb-1 text-[11px] text-muted">CPU</div><Sparkline points={samples.map((x) => x.cpu)} max={s.limits.cpuPercent} /></div>
                <div><div className="mb-1 text-[11px] text-muted">메모리</div><Sparkline points={samples.map((x) => x.memoryMb)} max={s.limits.memoryMb} color="var(--color-ok)" /></div>
              </div>
            )}
          </div>
        </Card>
        <GettingStarted s={s} />
      </div>
    </div>
  );
}

/** 처음이라면: 할 일을 누르면 그 메뉴가 열린다 (서버 화면이 "aude:goto" 를 듣는다) */
type Tip = [string, string?, string?];
function GettingStarted({ s }: { s: TabProps["s"] }) {
  const tips: Record<string, Tip[]> = {
    MINECRAFT: [["위의 켜기 버튼으로 서버를 켜세요."], ["플러그인 · 모드팩 설치하기", "plugins"], ["무료 주소 만들기 (포트 없이 접속)", "settings", "network"], ["친구 초대해서 함께 관리하기", "settings", "team"]],
    DISCORD_BOT: [["봇 토큰 연결하기", "bot"], ["시작 템플릿 넣기 (discord.js · discord.py)", "bot"], ["멈추면 자동으로 다시 켜기", "bot"]],
    TELEGRAM_BOT: [["BotFather 토큰 저장하기", "deploy", "telegram"], ["멈추면 자동으로 다시 켜기", "settings", "automation"]],
    APP: [["GitHub 자동 배포 켜기", "deploy"], ["주소 만들기", "settings", "network"], ["멈추면 자동으로 다시 켜기", "settings", "automation"]],
    DATABASE: [["위의 켜기 버튼으로 서버를 켜세요."], ["접속 주소 보기", "settings", "network"], ["백업 만들기", "backups"]],
    GENERAL: [["외부 프로그램 접속 계정 만들기", "settings", "general"], ["콘솔에서 명령어 실행하기"], ["컴퓨터 전체 백업하기", "backups"]],
  };
  const list = tips[s.category] ?? [["위의 켜기 버튼으로 서버를 켜세요."], ["설정 파일 고치기", "files"], ["친구 초대해서 함께 관리하기", "settings", "team"]];
  const go = (main: string, sub?: string) => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main, sub } }));
  return (
    <Card title="처음이라면">
      <ol className="space-y-2 text-sm">
        {list.map(([t, main, sub], i) => (
          <li key={t} className="flex items-center gap-3">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-bold text-muted">{i + 1}</span>
            {main ? <button type="button" onClick={() => go(main, sub)} className="text-left font-semibold text-white/85 hover:text-accent">{t} →</button> : <span className="text-muted">{t}</span>}
          </li>
        ))}
      </ol>
    </Card>
  );
}
