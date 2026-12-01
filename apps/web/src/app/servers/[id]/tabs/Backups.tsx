"use client";
import { api, bytes, dt } from "@/lib/api";
import { Button, Card, Table, Loading, useApi, useAction, Badge, StatusBadge, ask } from "@/components/ui";
import type { TabProps } from "../types";

type B = { id: string; name: string; bytes: number; createdAt: string; completed: boolean; successful: boolean; locked: boolean };

export function Backups({ s }: TabProps) {
  const list = useApi<B[]>(`/api/servers/${s.id}/backups`);
  const { busy, run } = useAction();
  return (
    <Card title={`백업 (${list.data?.length ?? 0} / ${s.limits.backups})`} actions={<Button size="sm" loading={busy === "create"} onClick={async () => { const name = await ask.prompt("백업 이름 (비워 두면 날짜로)", "", { ok: "백업 만들기" }); if (name === null) return; void run("create", async () => { await api(`/api/servers/${s.id}/backups`, { body: { name: name || undefined } }); await list.reload(); }, "백업을 시작했어요."); }}>백업 만들기</Button>}>
      {!list.data ? <Loading error={list.error} /> : (
        <Table head={["이름", "크기", "만든 시각", "상태", ""]} rows={list.data.map((b) => [
          <span key="n">{b.name} {b.locked && <Badge tone="warn">잠김</Badge>}</span>, bytes(b.bytes), dt(b.createdAt),
          <StatusBadge key="s" s={!b.completed ? "RUNNING" : b.successful ? "SUCCESS" : "FAILED"} />,
          <div key="a" className="flex justify-end gap-2 text-xs">
            <button className="text-brand2" onClick={() => run("dl", async () => { const r = await api<{ url: string }>(`/api/servers/${s.id}/backups/${b.id}`); window.open(r.url, "_blank"); })}>받기</button>
            <button className="text-brand2" onClick={() => run("lock", async () => { await api(`/api/servers/${s.id}/backups/${b.id}`, { body: { action: "lock" } }); await list.reload(); })}>{b.locked ? "잠금 해제" : "잠금"}</button>
            <button className="text-warn" onClick={async () => { if (await ask.confirm("현재 데이터가 이 백업으로 덮어써집니다. 복원할까요?")) void run("restore", () => api(`/api/servers/${s.id}/backups/${b.id}`, { body: { action: "restore" } }), "복원을 시작했습니다."); }}>복원</button>
            {!b.locked && <button className="text-bad" onClick={async () => { if (await ask.confirm("백업을 삭제할까요?")) void run("del", async () => { await api(`/api/servers/${s.id}/backups/${b.id}`, { method: "DELETE" }); await list.reload(); }); }}>삭제</button>}
          </div>,
        ])} empty="백업이 없습니다." />
      )}
    </Card>
  );
}
