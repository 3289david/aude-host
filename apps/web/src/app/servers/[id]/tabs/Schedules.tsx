"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Input, Field, Select, Loading, useApi, useAction, Toggle, Empty, Badge } from "@/components/ui";
import type { TabProps } from "../types";

type Task = { id: number; sequence_id: number; action: string; payload: string; time_offset: number };
type Sch = { id: number; name: string; cron: { minute: string; hour: string; day_of_month: string; month: string; day_of_week: string }; is_active: boolean; only_when_online: boolean; last_run_at: string | null; next_run_at: string | null; tasks: Task[] };

export function Schedules({ s }: TabProps) {
  const list = useApi<Sch[]>(`/api/servers/${s.id}/schedules`);
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: "", minute: "0", hour: "4", day_of_month: "*", month: "*", day_of_week: "*", is_active: true, only_when_online: false });
  const [task, setTask] = useState<Record<number, { action: string; payload: string; time_offset: number }>>({});
  return (
    <div className="space-y-5">
      <Card title="새 예약 작업">
        <div className="grid gap-3 md:grid-cols-6">
          <div className="md:col-span-2"><Field label="이름"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="매일 새벽 재시작" /></Field></div>
          {(["minute", "hour", "day_of_month", "month", "day_of_week"] as const).map((k) => <Field key={k} label={{ minute: "분", hour: "시", day_of_month: "일", month: "월", day_of_week: "요일" }[k]}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="font-mono" /></Field>)}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-6"><Toggle checked={f.is_active} onChange={(v) => setF({ ...f, is_active: v })} label="활성" /><Toggle checked={f.only_when_online} onChange={(v) => setF({ ...f, only_when_online: v })} label="서버가 켜져 있을 때만" />
          <Button className="ml-auto" disabled={!f.name} loading={busy === "c"} onClick={() => run("c", async () => { await api(`/api/servers/${s.id}/schedules`, { body: f }); await list.reload(); }, "만들었습니다.")}>만들기</Button></div>
        <p className="mt-2 text-xs text-muted">시간은 노드(서버) 시간대 기준 cron 식입니다.</p>
      </Card>
      {!list.data ? <Loading error={list.error} /> : list.data.length === 0 ? <Empty>예약 작업이 없습니다.</Empty> : list.data.map((sc) => (
        <Card key={sc.id} title={<span>{sc.name} {!sc.is_active && <Badge>비활성</Badge>} <span className="ml-2 font-mono text-xs text-muted">{sc.cron.minute} {sc.cron.hour} {sc.cron.day_of_month} {sc.cron.month} {sc.cron.day_of_week}</span></span>} actions={<>
          <Button size="sm" variant="ghost" onClick={() => run("x", () => api(`/api/servers/${s.id}/schedules/${sc.id}`, { method: "POST" }), "실행했습니다.")}>지금 실행</Button>
          <Button size="sm" variant="danger" onClick={() => { if (confirm("삭제할까요?")) void run("d", async () => { await api(`/api/servers/${s.id}/schedules/${sc.id}`, { method: "DELETE" }); await list.reload(); }); }}>삭제</Button>
        </>}>
          <div className="text-xs text-muted">마지막 실행 {dt(sc.last_run_at)} · 다음 실행 {dt(sc.next_run_at)}</div>
          <ul className="mt-3 space-y-1 text-sm">{sc.tasks.sort((a, b) => a.sequence_id - b.sequence_id).map((t) => <li key={t.id} className="flex justify-between rounded bg-panel2 px-3 py-1.5"><span><Badge tone="brand">{t.action}</Badge> <span className="font-mono">{t.payload}</span> <span className="text-xs text-muted">+{t.time_offset}s</span></span><button className="text-xs text-bad" onClick={() => run("dt", async () => { await api(`/api/servers/${s.id}/schedules/${sc.id}/tasks/${t.id}`, { method: "DELETE" }); await list.reload(); })}>삭제</button></li>)}</ul>
          <div className="mt-3 grid gap-2 md:grid-cols-[140px_1fr_100px_auto]">
            <Select value={task[sc.id]?.action ?? "command"} onChange={(e) => setTask({ ...task, [sc.id]: { ...(task[sc.id] ?? { payload: "", time_offset: 0 }), action: e.target.value } })}><option value="command">명령</option><option value="power">전원</option><option value="backup">백업</option></Select>
            <Input placeholder="명령 / start·stop·restart·kill / 백업 제외 파일" value={task[sc.id]?.payload ?? ""} onChange={(e) => setTask({ ...task, [sc.id]: { ...(task[sc.id] ?? { action: "command", time_offset: 0 }), payload: e.target.value } })} />
            <Input type="number" min={0} max={900} value={task[sc.id]?.time_offset ?? 0} onChange={(e) => setTask({ ...task, [sc.id]: { ...(task[sc.id] ?? { action: "command", payload: "" }), time_offset: Number(e.target.value) } })} />
            <Button size="sm" onClick={() => run("t", async () => { await api(`/api/servers/${s.id}/schedules/${sc.id}/tasks`, { body: task[sc.id] ?? { action: "command", payload: "", time_offset: 0 } }); await list.reload(); }, "작업을 추가했습니다.")}>작업 추가</Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
