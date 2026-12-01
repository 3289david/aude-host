"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api";
import { Button, Card, Input, Loading, useApi, useAction, Badge, Empty, ask } from "@/components/ui";
import type { TabProps } from "../types";

type P = { online: { count: number; max: number; players: string[] }; whitelist: { name: string }[]; banned: { name: string; reason: string }[]; ops: { name: string }[] };

export function Players({ s }: TabProps) {
  const d = useApi<P>(`/api/servers/${s.id}/mc/players`);
  // 버튼 없이 10초마다 알아서 새로 불러온다
  useEffect(() => { const t = setInterval(() => void d.reload(), 10_000); return () => clearInterval(t); }, [d.reload]);
  const { run } = useAction();
  const [name, setName] = useState("");
  const act = (action: string, player?: string, reason?: string) => run(action, async () => { await api(`/api/servers/${s.id}/mc/players`, { body: { action, player, reason } }); setTimeout(() => void d.reload(), 1200); }, "명령을 보냈습니다.");
  if (!d.data) return <Loading error={d.error} />;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title={`접속 중 (${d.data.online.count} / ${d.data.online.max})`}>
        {d.data.online.players.length === 0 ? <Empty>접속한 플레이어가 없습니다.</Empty> : d.data.online.players.map((p) => (
          <div key={p} className="flex items-center justify-between border-b border-line py-2 text-sm last:border-0">
            <span>{p} {d.data!.ops.some((o) => o.name === p) && <Badge tone="warn">OP</Badge>}</span>
            <span className="flex gap-2 text-xs"><button className="text-warn" onClick={async () => act("kick", p, await ask.prompt("사유") ?? "")}>추방</button><button className="text-bad" onClick={async () => { const r = await ask.prompt("밴 사유"); if (r !== null) void act("ban", p, r); }}>밴</button></span>
          </div>
        ))}
      </Card>
      <Card title="플레이어 관리">
        <div className="flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="플레이어 이름" /></div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" disabled={!name} onClick={() => act("whitelistAdd", name)}>화이트리스트 추가</Button>
          <Button size="sm" variant="subtle" disabled={!name} onClick={() => act("whitelistRemove", name)}>화이트리스트 제거</Button>
          <Button size="sm" variant="subtle" disabled={!name} onClick={() => act("op", name)}>OP</Button>
          <Button size="sm" variant="subtle" disabled={!name} onClick={() => act("deop", name)}>OP 해제</Button>
          <Button size="sm" variant="subtle" disabled={!name} onClick={() => act("pardon", name)}>밴 해제</Button>
        </div>
        <div className="mt-4 flex gap-2"><Button size="sm" variant="ghost" onClick={() => act("whitelistOn")}>화이트리스트 켜기</Button><Button size="sm" variant="ghost" onClick={() => act("whitelistOff")}>화이트리스트 끄기</Button></div>
      </Card>
      <Card title={`화이트리스트 (${d.data.whitelist.length})`}>{d.data.whitelist.length ? <div className="flex flex-wrap gap-2">{d.data.whitelist.map((w) => <Badge key={w.name}>{w.name}</Badge>)}</div> : <Empty>비어 있습니다.</Empty>}</Card>
      <Card title={`밴 목록 (${d.data.banned.length})`}>{d.data.banned.length ? d.data.banned.map((b) => <div key={b.name} className="flex justify-between py-1 text-sm"><span>{b.name} <span className="text-xs text-muted">{b.reason}</span></span><button className="text-xs text-brand2" onClick={() => act("pardon", b.name)}>해제</button></div>) : <Empty>비어 있습니다.</Empty>}</Card>
    </div>
  );
}
