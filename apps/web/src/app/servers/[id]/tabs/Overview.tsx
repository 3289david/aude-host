"use client";
import { useEffect, useState } from "react";
import { api, mb, bytes } from "@/lib/api";
import { Card, Sparkline, useApi } from "@/components/ui";
import type { LiveStats } from "./Console";
import { Workbench } from "./Workbench";
import type { TabProps } from "../types";

type Metrics = { samples: { cpu: number; memoryMb: number; diskMb: number; at: string }[] };

const STATE: Record<string, string> = { running: "켜져 있음", starting: "켜는 중", stopping: "끄는 중", offline: "꺼져 있음", unknown: "확인 안 됨" };

export function Overview({ s, startAi }: TabProps & { startAi?: boolean }) {
  const [live, setLive] = useState<Partial<LiveStats>>({});
  const metrics = useApi<Metrics>(`/api/servers/${s.id}/metrics?hours=24`);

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

  const samples = metrics.data?.samples ?? [];

  const pct = (v: number, m: number) => (m > 0 ? Math.min(100, (v / m) * 100) : 0);
  const tiles: { label: string; value: string; sub: string; pct?: number; tone?: string }[] = [
    { label: "상태", value: STATE[live.state ?? ""] ?? "확인 중", sub: live.uptimeMs ? `${Math.floor(live.uptimeMs / 3600000)}시간째 켜져 있어요` : "", tone: live.state === "running" ? "text-ok" : live.state === "starting" || live.state === "stopping" ? "text-warn" : "text-white/70" },
    { label: "CPU", value: `${(live.cpu ?? 0).toFixed(0)}%`, sub: `최대 ${s.limits.cpuPercent}%`, pct: pct(live.cpu ?? 0, s.limits.cpuPercent) },
    { label: "메모리", value: mb(live.memoryMb ?? 0), sub: `${mb(s.limits.memoryMb)} 중`, pct: pct(live.memoryMb ?? 0, s.limits.memoryMb) },
    { label: "저장공간", value: mb(live.diskMb ?? 0), sub: `${mb(s.limits.diskMb)} 중`, pct: pct(live.diskMb ?? 0, s.limits.diskMb) },
  ];

  return (
    <div className="space-y-5">
      {/* 지금 상태: 한 줄에 4칸 */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-line bg-white/[0.02] p-4">
            <div className="text-xs text-muted">{t.label}</div>
            <div className={`mt-1 text-xl font-extrabold ${t.tone ?? ""}`}>{t.value}</div>
            {t.pct !== undefined
              ? <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className={`h-full rounded-full transition-[width] duration-700 ${t.pct > 90 ? "bg-bad" : t.pct > 70 ? "bg-warn" : "bg-accent"}`} style={{ width: `${t.pct}%` }} /></div>
              : null}
            <div className="mt-1.5 truncate text-xs text-muted">{t.sub || "\u00a0"}</div>
          </div>
        ))}
      </div>

      <Workbench s={s} startAi={startAi} onStats={(x) => setLive((p) => ({ ...p, ...x }))} />

      <div className="grid gap-5 lg:grid-cols-2">
        <GettingStarted s={s} />
        <Card title="최근 24시간">
          {samples.length > 1 ? (
            <div className="space-y-3">
              <div><div className="mb-1 text-[11px] text-muted">CPU</div><Sparkline points={samples.map((x) => x.cpu)} max={s.limits.cpuPercent} /></div>
              <div><div className="mb-1 text-[11px] text-muted">메모리</div><Sparkline points={samples.map((x) => x.memoryMb)} max={s.limits.memoryMb} color="var(--color-ok)" /></div>
              <div className="text-xs text-muted">네트워크 받음 {bytes(live.netRx ?? 0)} · 보냄 {bytes(live.netTx ?? 0)}</div>
            </div>
          ) : <p className="text-sm text-muted">서버를 켜 두면 사용량 그래프가 여기에 쌓여요.</p>}
        </Card>
      </div>
    </div>
  );
}

/** 처음이라면: 할 일을 누르면 그 메뉴가 열린다 (서버 화면이 "aude:goto" 를 듣는다) */
type Tip = [string, string?, string?];
function GettingStarted({ s }: { s: TabProps["s"] }) {
  const tips: Record<string, Tip[]> = {
    MINECRAFT: [["위의 켜기 버튼으로 서버를 켜세요."], ["플러그인 · 모드 설치하기", "plugins"], ["OP · 화이트리스트 관리하기", "players"], ["내 디스코드에서 관리하기", "discord"], ["친구와 함께 관리하기", "settings", "team"]],
    DISCORD_BOT: [["봇 토큰 연결하기", "bot"], ["시작 템플릿 넣기 (discord.js · discord.py)", "bot"], ["멈추면 자동으로 다시 켜기", "bot"]],
    TELEGRAM_BOT: [["BotFather 토큰 저장하기", "deploy", "telegram"], ["멈추면 자동으로 다시 켜기", "settings", "automation"]],
    APP: [["GitHub 자동 배포 켜기", "deploy"], ["주소 만들기", "settings", "network"], ["멈추면 자동으로 다시 켜기", "settings", "automation"]],
    DATABASE: [["위의 켜기 버튼으로 서버를 켜세요."], ["접속 주소 보기", "settings", "network"], ["백업 만들기", "backups"]],
    GENERAL: [["외부 프로그램 접속 계정 만들기", "settings", "general"], ["콘솔에서 명령어 실행하기"], ["컴퓨터 전체 백업하기", "backups"]],
  };
  const list = tips[s.category] ?? [["위의 켜기 버튼으로 서버를 켜세요."], ["설정 파일 고치기", "files"], ["친구 초대해서 함께 관리하기", "settings", "team"]];
  const go = (main: string, sub?: string) => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main, sub } }));
  return (
    <Card title="할 수 있는 일">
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
