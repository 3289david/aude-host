"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Card, Input, Table, Loading, useApi, useAction, Badge, StatusBadge, Copy, Select } from "@/components/ui";
import type { TabProps } from "../types";

type Alloc = { id: number; ip: string; ip_alias: string | null; port: number; notes: string | null; is_default: boolean };
type Dom = { id: string; type: string; hostname: string; sslStatus: string | null; verified: boolean };
type Net = { allocations: Alloc[]; domains: Dom[]; connectHost?: string; publicIp: string | null; lxcIp: string | null; dedicatedIp: string | null; portStart: number | null; portCount: number | null; baseDomain: string | null; cnameTarget: string | null };
type Custom = { instructions: { cname: { name: string; value: string }; txt: { name: string; value: string; type: string } | null; sslValidation: { txt_name: string; txt_value: string }[] } };

export function Network({ s }: TabProps) {
  const net = useApi<Net>(`/api/servers/${s.id}/network`);
  const { busy, run } = useAction();
  const [sub, setSub] = useState("");
  const [base, setBase] = useState("");
  const bases = useApi<{ bases: string[] }>("/api/sites");
  const [host, setHost] = useState("");
  const [inst, setInst] = useState<Custom["instructions"] | null>(null);
  if (!net.data) return <Loading error={net.error} />;
  const d = net.data;
  return (
    <div className="space-y-5">
      {s.backend === "PTERODACTYL" && (
        <Card title={`포트 할당 (${d.allocations.length} / ${s.limits.allocations})`} actions={<Button size="sm" disabled={d.allocations.length >= s.limits.allocations} loading={busy === "add"} onClick={() => run("add", async () => { await api(`/api/servers/${s.id}/network`, { method: "POST" }); await net.reload(); }, "포트를 추가했습니다.")}>포트 추가</Button>}>
          <Table head={["주소", "메모", ""]} rows={d.allocations.map((a) => [
            <span key="a" className="font-mono">{d.connectHost ?? d.publicIp ?? a.ip_alias ?? a.ip}:{a.port} {a.is_default && <Badge tone="brand">기본</Badge>}</span>,
            <input key="n" defaultValue={a.notes ?? ""} className="w-full bg-transparent text-sm outline-none" placeholder="메모" onBlur={(e) => { if (e.target.value !== (a.notes ?? "")) void run("note", () => api(`/api/servers/${s.id}/network/allocations/${a.id}`, { body: { notes: e.target.value } })); }} />,
            <div key="x" className="flex justify-end gap-2 text-xs">{!a.is_default && <><button className="text-brand2" onClick={() => run("p", async () => { await api(`/api/servers/${s.id}/network/allocations/${a.id}`, { body: { primary: true } }); await net.reload(); })}>기본으로</button><button className="text-bad" onClick={() => run("d", async () => { await api(`/api/servers/${s.id}/network/allocations/${a.id}`, { method: "DELETE" }); await net.reload(); })}>삭제</button></>}</div>,
          ])} />
        </Card>
      )}
      {s.backend === "LXC" && (
        <Card title="포트 포워딩">
          {d.portStart ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-mono text-lg font-bold">{d.connectHost ?? d.publicIp}:{d.portStart} ~ {d.portStart + (d.portCount ?? 0) - 1}</span>
                <Badge tone="brand">{(d.portCount ?? 0).toLocaleString()}개 · TCP · UDP</Badge>
              </div>
              <p className="text-sm text-muted">서버 안에서 같은 번호 포트로 열면 바로 접속돼요. 예: 서버에서 {d.portStart} 포트로 열기 → {d.connectHost ?? d.publicIp}:{d.portStart}</p>
            </div>
          ) : <p className="text-sm text-muted">포트 포워딩이 없어요.</p>}
          <div className="mt-4 grid gap-2 border-t border-line pt-4 text-sm sm:grid-cols-2">
            <div><span className="text-muted">전용 IP</span> <span className="font-mono">{d.dedicatedIp ?? "없음"}</span></div>
            <div><span className="text-muted">내부 IP</span> <span className="font-mono">{d.lxcIp ?? "-"}</span></div>
          </div>
        </Card>
      )}
      <Card title="주소 (도메인)" actions={<a href="/sites" className="text-xs font-semibold text-accent">관리하기 →</a>}>
        {d.domains.length === 0 ? <p className="text-sm text-muted">연결된 주소가 없어요. <a href="/sites" className="text-accent underline">play.krl.kr 같은 주소 만들기</a></p> : (
          <div className="space-y-2">{d.domains.map((x) => <div key={x.id} className="flex items-center gap-2 text-sm"><i className={`h-2 w-2 rounded-full ${x.verified ? "bg-ok" : "bg-warn"}`} /><span className="font-mono">{x.hostname}</span><Copy text={x.hostname} /></div>)}</div>
        )}
      </Card>
    </div>
  );
}
