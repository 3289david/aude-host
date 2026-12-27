"use client";
import { api, bytes, dt } from "@/lib/api";
import { useState } from "react";
import { Button, Card, Table, Loading, useApi, useAction, Badge, StatusBadge, ask, Toggle, Select, Field } from "@/components/ui";
import { Folds, Fold } from "@/components/Fold";
import { RowButton } from "@/components/FileIcon";
import type { TabProps } from "../types";

type B = { id: string; name: string; bytes: number; createdAt: string; completed: boolean; successful: boolean; locked: boolean };

type Auto = { on: boolean; hour: number; keep: number; limit: number; lastAt: string | null; error: string | null };

function AutoBackup({ id }: { id: string }) {
  const d = useApi<Auto>(`/api/servers/${id}/backups/auto`);
  const { run } = useAction();
  const [f, setF] = useState<{ hour: number; keep: number } | null>(null);
  if (!d.data) return null;
  const a = d.data, v = f ?? { hour: a.hour, keep: a.keep };
  const save = (body: Partial<Auto>, msg: string) => run("auto", async () => { await api(`/api/servers/${id}/backups/auto`, { method: "PATCH", body }); await d.reload(); setF(null); }, msg);
  return (
    <Folds>
      <Fold title="자동 백업" sub={a.error ?? (a.lastAt ? `마지막: ${dt(a.lastAt)}` : undefined)} value={a.on ? `매일 ${a.hour}시 · ${a.keep}개 보관` : "꺼짐"}
        actions={<Toggle checked={a.on} onChange={(on) => void save({ on }, on ? "자동 백업을 켰어요." : "자동 백업을 껐어요.")} label="자동 백업" />}>
        <div className="space-y-4">
          <Field label="시각"><Select value={String(v.hour)} onChange={(e) => setF({ ...v, hour: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}시</option>)}</Select></Field>
          <Field label="남길 개수"><Select value={String(v.keep)} onChange={(e) => setF({ ...v, keep: Number(e.target.value) })}>{Array.from({ length: a.limit }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}개</option>)}</Select></Field>
          <div className="flex justify-end"><Button onClick={() => void save(v, "저장했어요.")}>저장</Button></div>
        </div>
      </Fold>
    </Folds>
  );
}

export function Backups({ s }: TabProps) {
  const list = useApi<B[]>(`/api/servers/${s.id}/backups`);
  const { busy, run } = useAction();
  return (
    <div className="space-y-5">
    <AutoBackup id={s.id} />
    <Card title={`백업 (${list.data?.length ?? 0} / ${s.limits.backups})`} actions={<Button size="sm" loading={busy === "create"} onClick={async () => { const name = await ask.prompt("백업 이름 (비워 두면 날짜로)", "", { ok: "백업 만들기" }); if (name === null) return; void run("create", async () => { await api(`/api/servers/${s.id}/backups`, { body: { name: name || undefined } }); await list.reload(); }, "백업을 시작했어요."); }}>백업 만들기</Button>}>
      {!list.data ? <Loading error={list.error} /> : (
        <Table head={["이름", "크기", "만든 시각", "상태", ""]} rows={list.data.map((b) => [
          <span key="n">{b.name} {b.locked && <Badge tone="warn">잠김</Badge>}</span>, bytes(b.bytes), dt(b.createdAt),
          <StatusBadge key="s" s={!b.completed ? "RUNNING" : b.successful ? "SUCCESS" : "FAILED"} />,
          <div key="a" className="flex flex-wrap justify-end gap-1.5">
            <RowButton icon="download" disabled={!b.completed} onClick={() => run("dl", async () => { const r = await api<{ url: string }>(`/api/servers/${s.id}/backups/${b.id}`); window.open(r.url, "_blank"); })}>받기</RowButton>
            <RowButton icon={b.locked ? "unlock" : "lock"} onClick={() => run("lock", async () => { await api(`/api/servers/${s.id}/backups/${b.id}`, { body: { action: "lock" } }); await list.reload(); }, b.locked ? "잠금을 풀었어요." : "잠갔어요. 자동으로 지워지지 않아요.")}>{b.locked ? "잠금 풀기" : "잠금"}</RowButton>
            <RowButton icon="restore" tone="warn" disabled={!b.successful} onClick={async () => { if (await ask.confirm("지금 데이터가 이 백업으로 바뀌어요. 복원할까요?")) void run("restore", () => api(`/api/servers/${s.id}/backups/${b.id}`, { body: { action: "restore" } }), "복원을 시작했어요."); }}>복원</RowButton>
            <RowButton icon="trash" tone="bad" disabled={b.locked} title={b.locked ? "잠긴 백업은 잠금을 풀어야 지울 수 있어요" : undefined} onClick={async () => { if (await ask.confirm("백업을 지울까요? 되돌릴 수 없어요.")) void run("del", async () => { await api(`/api/servers/${s.id}/backups/${b.id}`, { method: "DELETE" }); await list.reload(); }, "지웠어요."); }}>삭제</RowButton>
          </div>,
        ])} empty="백업이 없어요." />
      )}
    </Card>
    </div>
  );
}
