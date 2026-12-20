"use client";
// 다른 곳(Storage Box)에 둔 우리 백업
import { useEffect } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Table, Loading, useApi, useAction, Badge } from "@/components/ui";

type Step = { name: string; ok: boolean; ms: number; bytes?: number; detail?: string };
type Run = { id: string; trigger: "auto" | "manual"; status: "QUEUED" | "RUNNING" | "OK" | "FAIL"; steps: Step[]; bytes: number; error: string | null; createdAt: string; startedAt: string | null; finishedAt: string | null };
type S = { ready: boolean; target: string | null; hour: number; keepDays: number; folders: string[]; runs: Run[] };
const ST: Record<Run["status"], [string, "ok" | "warn" | "bad" | "muted"]> = { QUEUED: ["기다리는 중", "muted"], RUNNING: ["백업하는 중", "warn"], OK: ["끝남", "ok"], FAIL: ["실패", "bad"] };
const size = (n: number) => (n >= 1 << 30 ? `${(n / (1 << 30)).toFixed(1)}GB` : n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)}MB` : `${Math.round(n / 1024)}KB`);
const took = (r: Run) => (r.startedAt && r.finishedAt ? `${Math.max(1, Math.round((+new Date(r.finishedAt) - +new Date(r.startedAt)) / 60000))}분` : "");

export function Backups() {
  const d = useApi<S>("/api/admin/backups");
  const { busy, run } = useAction();
  const live = d.data?.runs.some((r) => r.status === "QUEUED" || r.status === "RUNNING");
  useEffect(() => { if (!live) return; const id = setInterval(() => void d.reload(), 5000); return () => clearInterval(id); }, [live, d]);
  if (!d.data) return <Card title="백업"><Loading error={d.error} /></Card>;
  const s = d.data, last = s.runs.find((r) => r.status === "OK");
  return (
    <Card title="백업" actions={<Button size="sm" loading={busy === "run"} disabled={!s.ready || live} onClick={() => run("run", async () => { await api("/api/admin/backups", { body: {} }); await d.reload(); }, "1분 안에 시작해요.")}>지금 백업</Button>}>
      <div className="mb-5 grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-xl bg-white/[0.04] px-4 py-3"><div className="text-muted">보관하는 곳</div><div className="mt-1 break-all font-semibold">{s.ready ? s.target : <span className="text-bad">설정이 필요해요</span>}</div></div>
        <div className="rounded-xl bg-white/[0.04] px-4 py-3"><div className="text-muted">자동 백업</div><div className="mt-1 font-semibold">매일 {s.hour}시 · DB {s.keepDays}일 보관</div></div>
        <div className="rounded-xl bg-white/[0.04] px-4 py-3"><div className="text-muted">마지막 성공</div><div className="mt-1 font-semibold">{last ? dt(last.finishedAt ?? last.createdAt) : "아직 없어요"}</div></div>
      </div>
      {!s.ready && <p className="mb-4 rounded-xl bg-warn/10 px-4 py-3 text-sm text-warn">.env 에 STORAGEBOX_HOST · STORAGEBOX_USER 를 넣고, 키 파일을 /etc/aude/storagebox_key 에 두세요. 자세히는 deploy/BACKUP.md 에 있어요.</p>}
      <Table empty="아직 백업 기록이 없어요." head={["시작", "방식", "상태", "올린 양", "걸린 시간", "단계"]} rows={s.runs.map((r) => [
        dt(r.startedAt ?? r.createdAt), r.trigger === "auto" ? "자동" : "직접", <Badge key="s" tone={ST[r.status][1]}>{ST[r.status][0]}</Badge>, r.bytes ? size(r.bytes) : "", took(r),
        <span key="d" className="text-xs">{r.steps.map((x) => <span key={x.name} title={x.detail} className={x.ok ? "mr-2 text-ok" : "mr-2 text-bad"}>{x.ok ? "✓" : "✕"} {x.name}</span>)}{r.error && <div className="mt-1 text-bad">{r.error}</div>}</span>,
      ])} />
    </Card>
  );
}
