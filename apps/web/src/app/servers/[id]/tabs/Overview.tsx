"use client";
import { useEffect, useState } from "react";
import { api, mb, bytes } from "@/lib/api";
import { Card, Meter, Sparkline, useApi } from "@/components/ui";
import { Console, type LiveStats } from "./Console";
import type { TabProps } from "../types";

type Metrics = { samples: { cpu: number; memoryMb: number; diskMb: number; at: string }[] };

const STATE: Record<string, string> = { running: "켜져 있음", starting: "켜는 중", stopping: "끄는 중", offline: "꺼져 있음" };

export function Overview({ s }: TabProps) {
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
    <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
      <div className="space-y-5">
        {s.permissions["console.read"] ? <Console serverId={s.id} canWrite={s.permissions["console.write"]} onStats={(x) => setLive((p) => ({ ...p, ...x }))} /> : <Card>콘솔 권한이 없습니다.</Card>}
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

function GettingStarted({ s }: { s: TabProps["s"] }) {
  const tips: Record<string, string[]> = {
    MINECRAFT: ["위의 켜기 버튼으로 서버를 켜세요.", "'플러그인' 메뉴에서 플러그인 · 모드팩을 바로 설치할 수 있어요.", "'도메인' 메뉴에서 무료 주소를 만들면 포트 없이 접속돼요."],
    DISCORD_BOT: ["'파일'에 봇 코드를 올리거나 '배포'에서 GitHub 를 연결하세요.", "'설정 › 시작 설정'에서 시작 파일을 정해요.", "'설정 › 자동화'에서 꺼지면 자동으로 다시 켜기를 켜세요."],
    TELEGRAM_BOT: ["'배포 › 텔레그램'에 BotFather 토큰을 저장하세요.", "Webhook 모드는 도메인을 연결한 뒤 켤 수 있어요.", "봇 코드는 BOT_TOKEN 환경변수를 읽도록 작성하세요."],
    APP: ["'배포'에서 GitHub 자동 배포를 켜세요.", "'도메인' 메뉴에서 주소를 만들면 HTTPS 로 접속돼요.", "'설정 › 자동화'의 상태 확인을 켜면 멈췄을 때 다시 켜져요."],
    GENERAL: ["'설정 › 자동화'의 SFTP/SSH 에서 SSH 계정을 만드세요.", "콘솔은 실제 리눅스 쉘이에요.", "'파일 › 백업'은 컴퓨터 전체를 저장해요."],
  };
  const list = tips[s.category] ?? ["위의 켜기 버튼으로 서버를 켜세요.", "'파일'에서 설정 파일을 고칠 수 있어요.", "'설정 › 함께 관리'에서 친구를 초대하세요."];
  return <Card title="처음이라면"><ol className="list-decimal space-y-2 pl-4 text-sm text-muted">{list.map((x) => <li key={x}>{x}</li>)}</ol></Card>;
}
