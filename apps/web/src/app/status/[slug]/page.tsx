import { notFound } from "next/navigation";
import { publicStatus } from "@/lib/status";
import { Badge } from "@/components/ui";

export const dynamic = "force-dynamic";

type S = { name: string; category: string; state: string; maintenanceMsg: string | null; discordInvite: string | null; uptime90d: number | null; lastLatencyMs: number | null; days: { day: string; ratio: number }[]; monitored: boolean };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s: S | null = await publicStatus(slug);
  if (!s) notFound();
  const tone = s.state === "running" ? "ok" : s.state === "maintenance" || s.state === "starting" ? "warn" : "bad";
  const label = { running: "정상 운영 중", maintenance: "유지보수 중", starting: "시작 중", offline: "오프라인", suspended: "중지됨", stopping: "정지 중", unknown: "확인 불가" }[s.state] ?? s.state;
  return (
    <div className="mx-auto max-w-3xl px-4 py-16">
      <div className="text-sm text-muted">Audest Hosting 상태 페이지</div>
      <h1 className="mt-1 text-3xl font-bold">{s.name}</h1>
      <div className="mt-6 flex items-center gap-3 rounded-xl border border-line bg-panel p-5"><Badge tone={tone}>{label}</Badge>{s.lastLatencyMs !== null && <span className="text-sm text-muted">응답 {s.lastLatencyMs}ms</span>}</div>
      {s.maintenanceMsg && s.state === "maintenance" && <p className="mt-3 rounded-lg bg-warn/10 p-3 text-sm text-warn">{s.maintenanceMsg}</p>}
      <div className="mt-8 rounded-xl border border-line bg-panel p-5">
        <div className="flex justify-between text-sm"><span>최근 90일 가동률</span><b>{s.uptime90d === null ? (s.monitored ? "기록 수집 중" : "모니터링 꺼짐") : `${(s.uptime90d * 100).toFixed(2)}%`}</b></div>
        <div className="mt-3 flex h-8 gap-[2px]">{s.days.slice(-90).map((d) => <div key={d.day} title={`${d.day} ${(d.ratio * 100).toFixed(1)}%`} className={`flex-1 rounded-sm ${d.ratio >= 0.99 ? "bg-ok" : d.ratio >= 0.9 ? "bg-warn" : "bg-bad"}`} />)}</div>
      </div>
      {s.discordInvite && <a href={s.discordInvite} target="_blank" rel="noreferrer" className="mt-8 inline-block rounded-lg bg-[#5865F2] px-5 py-2.5 text-sm font-semibold text-white">디스코드 참여하기</a>}
      <p className="mt-12 text-center text-xs text-muted">Hosted on <a href="/" className="underline">Audest Hosting</a></p>
    </div>
  );
}
