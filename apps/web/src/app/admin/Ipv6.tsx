"use client";
import { useState } from "react";
import { api, ago, dt } from "@/lib/api";
import { Badge, Button, Copy, Field, Input, Loading, Modal, Select, ask, toast, useAction, useApi } from "@/components/ui";

type Prefix = { id: string; cidr: string; parentId: string | null; nodeId: string | null; edgeId: string | null; purpose: string; announce: boolean; label: string | null; addresses: number; tunnels: number; reverseZone: string | null };
type Node = { id: string; name: string; location: string; backend: string; ip6AgentAt: string | null; ip6UpAt: string | null; wgEndpoint: string | null; hasSecret: boolean };
type Edge = { id: string; name: string; host: string; port: number; endpoint: string; publicKey: string | null; lastSeenAt: string | null; live: boolean; blocks: string[] };
type Data = { prefixes: Prefix[]; nodes: Node[]; edges: Edge[]; backups: { id: string; createdAt: string }[]; ptrZone: string | null };

const PURPOSE: Record<string, string> = { block: "받은 대역", servers: "서버 주소", docker: "컨테이너 망", tunnels: "어디서나 연결" };

/** 관리자: IPv6 대역 등록 · 나누기 · 노드 에이전트 · 백업 */
export function Ipv6() {
  const q = useApi<Data>("/api/admin/ipv6");
  const { busy, run } = useAction();
  const [carve, setCarve] = useState<Prefix | null>(null);
  const [secret, setSecret] = useState<{ nodeId: string; secret: string } | null>(null);
  const [edgeKey, setEdgeKey] = useState<{ id: string; secret: string } | null>(null);
  const [addingEdge, setAddingEdge] = useState(false);
  if (!q.data) return <Loading error={q.error} />;
  const { prefixes, nodes, edges, backups, ptrZone } = q.data;
  const edgeName = (id: string | null) => edges.find((e) => e.id === id)?.name ?? "";
  const post = <T,>(body: Record<string, unknown>, msg?: string) => run(String(body.do), async () => { const r = await api<T>("/api/admin/ipv6", { body }); await q.reload(); return r; }, msg);
  const nodeName = (id: string | null) => nodes.find((n) => n.id === id)?.name ?? "맡긴 노드 없음";
  const blocks = prefixes.filter((p) => !p.parentId);

  return (
    <div className="space-y-8">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold">엣지</h3>
          <Button size="sm" onClick={() => setAddingEdge(true)}>엣지 추가</Button>
        </div>
        <p className="mt-1 text-sm text-muted">BGP 를 받는 VPS 예요. 대역을 인터넷에 알리고, 집 서버(노드)들과 WireGuard 로 이어서 주소를 그 노드로 보내요. 집 서버는 공인 IPv6 이 없어도 되고 집 주소도 드러나지 않아요.</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-white/[0.02] px-4 py-3 text-sm">
          {["인터넷", "엣지 (BGP)", "WireGuard", "집 서버 (노드)", "컨테이너"].map((x, i) => <span key={x} className="flex items-center gap-2">{i > 0 && <span className="text-muted">⇄</span>}<span className={i === 1 ? "rounded-lg bg-accent/20 px-2 py-0.5 font-semibold" : ""}>{x}</span></span>)}
        </div>
        <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
          {edges.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <b>{e.name}</b><span className="font-mono text-xs text-muted">{e.endpoint}</span>
              <Badge tone={e.live ? "ok" : e.lastSeenAt ? "warn" : "muted"}>{e.lastSeenAt ? `${ago(e.lastSeenAt)} 보고` : "에이전트 없음"}</Badge>
              <span className="text-muted">{e.blocks.length ? e.blocks.join(", ") : "맡은 대역 없음"}</span>
              <span className="font-mono text-xs text-muted">EDGE_ID={e.id}</span><Copy text={e.id} />
              <button className="ml-auto text-bad" onClick={async () => { if (await ask.confirm(`${e.name} 엣지를 지울까요?`)) await post({ do: "edgeDelete", id: e.id }, "지웠어요."); }}>지우기</button>
            </li>
          ))}
          {!edges.length && <li className="px-4 py-4 text-center text-sm text-muted">아직 엣지가 없어요. 엣지가 없으면 대역을 노드가 직접 알려요.</li>}
        </ul>
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold">대역</h3>
          <Button size="sm" loading={busy === "block"} onClick={async () => { const cidr = await ask.prompt("받은 대역 (예: 2001:db8:1234::/48)", "", { placeholder: "2001:db8:1234::/48" }); if (cidr) await post({ do: "block", cidr }, "대역을 넣었어요."); }}>대역 넣기</Button>
        </div>
        <p className="mt-1 text-sm text-muted">받은 대역을 엣지에 맡기고, 노드마다 서버 주소(/64 이상), 컨테이너 망(/64), 어디서나 연결(/56 등)로 나눠 맡겨요.</p>
        <div className="mt-3 space-y-4">
          {blocks.map((b) => (
            <div key={b.id} className="rounded-2xl border border-line">
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <b className="font-mono">{b.cidr}</b>{b.label && <span className="text-sm text-muted">{b.label}</span>}
                <Badge tone={b.announce ? "ok" : "muted"}>{!b.announce ? "알리지 않음" : b.edgeId ? `${edgeName(b.edgeId)} 엣지에서 알림` : `${nodeName(b.nodeId)} 노드에서 알림`}</Badge>
                <span className="ml-auto flex gap-3 text-sm">
                  <button className="text-accent" onClick={() => setCarve(b)}>나누기</button>
                  <AnnounceButton p={b} nodes={nodes} edges={edges} onSave={async (v) => { if (v.edgeId !== b.edgeId) await post({ do: "blockEdge", id: b.id, edgeId: v.edgeId }); await post({ do: "update", id: b.id, nodeId: v.edgeId ? b.nodeId : v.nodeId, announce: v.announce }, "저장했어요."); }} />
                  <button className="text-bad" onClick={async () => { if (await ask.confirm(`${b.cidr} 를 지울까요?`)) await post({ do: "delete", id: b.id }, "지웠어요."); }}>지우기</button>
                </span>
              </div>
              {b.reverseZone && <p className="px-4 pb-2 text-xs text-muted">역방향 존: <span className="font-mono">{b.reverseZone}</span> {ptrZone === b.reverseZone ? <Badge tone="ok">켜짐</Badge> : <span>(IPV6_PTR_ZONE 에 넣으면 켜져요)</span>}</p>}
              <ul className="divide-y divide-line border-t border-line">
                {prefixes.filter((p) => p.parentId === b.id).map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="font-mono">{p.cidr}</span><Badge tone="brand">{PURPOSE[p.purpose] ?? p.purpose}</Badge><span className="text-muted">{nodeName(p.nodeId)}</span>
                    <span className="text-muted">{p.purpose === "tunnels" ? `연결 ${p.tunnels}` : p.purpose === "servers" ? `주소 ${p.addresses}` : ""}</span>
                    {p.announce && <Badge tone="ok">알림</Badge>}
                    <button className="ml-auto text-bad" onClick={async () => { if (await ask.confirm(`${p.cidr} 를 지울까요?`)) await post({ do: "delete", id: p.id }, "지웠어요."); }}>지우기</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!blocks.length && <p className="rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">아직 대역이 없어요.</p>}
        </div>
      </section>

      <section>
        <h3 className="font-bold">노드 에이전트</h3>
        <p className="mt-1 text-sm text-muted">노드에서 scripts/node/install-net-agent.sh 를 실행하고, 아래 키를 /etc/aude/net.env 에 넣어요.</p>
        <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
          {nodes.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <b>{n.name}</b><span className="text-muted">{n.location} · {n.backend}</span>
              {n.ip6AgentAt ? <Badge tone={Date.now() - new Date(n.ip6AgentAt).getTime() < 600_000 ? "ok" : "warn"}>{ago(n.ip6AgentAt)} 보고</Badge> : <Badge>에이전트 없음</Badge>}
              {n.ip6UpAt && <Badge tone={Date.now() - new Date(n.ip6UpAt).getTime() < 300_000 ? "ok" : "warn"}>엣지 연결 {ago(n.ip6UpAt)}</Badge>}
              {n.wgEndpoint && <span className="font-mono text-xs text-muted">{n.wgEndpoint}</span>}
              <span className="font-mono text-xs text-muted">NODE_ID={n.id}</span><Copy text={n.id} />
              <button className="ml-auto text-accent" onClick={async () => { if (!n.hasSecret || (await ask.confirm("키를 새로 만들면 지금 키는 더 못 써요. 만들까요?"))) { const r = await post<{ nodeId: string; secret: string }>({ do: "secret", nodeId: n.id }); if (r) setSecret(r); } }}>{n.hasSecret ? "키 다시 만들기" : "키 만들기"}</button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold">전체 백업</h3>
          <Button size="sm" variant="ghost" loading={busy === "backup"} onClick={() => void post({ do: "backup" }, "저장했어요.")}>지금 저장</Button>
        </div>
        <p className="mt-1 text-sm text-muted">대역, 할당, 방화벽, 연결을 하루에 한 번 저장하고 14개를 남겨요. 되돌리면 사라진 대역과 할당을 다시 넣어요.</p>
        <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
          {backups.map((b) => (
            <li key={b.id} className="flex items-center justify-between px-4 py-2.5 text-sm"><span>{dt(b.createdAt)}</span>
              <button className="text-accent" onClick={async () => { if (await ask.confirm("이 백업으로 되돌릴까요?")) { const r = await post<{ changed: number }>({ do: "restore", id: b.id }); if (r) toast.ok(`${r.changed}개를 되돌렸어요.`); } }}>되돌리기</button>
            </li>
          ))}
          {!backups.length && <li className="px-4 py-2.5 text-sm text-muted">아직 백업이 없어요.</li>}
        </ul>
      </section>

      {carve && <Carve p={carve} nodes={nodes} busy={busy === "carve"} onClose={() => setCarve(null)} onSave={async (v) => { const r = await post({ do: "carve", parentId: carve.id, ...v }, "나눴어요."); if (r) setCarve(null); }} />}
      <AddEdge open={addingEdge} busy={busy === "edge"} onClose={() => setAddingEdge(false)} onSave={async (v) => { const r = await post<{ id: string; secret: string }>({ do: "edge", ...v }); if (r) { setAddingEdge(false); setEdgeKey(r); } }} />
      <Modal open={!!edgeKey} onClose={() => setEdgeKey(null)} title="엣지 설치">
        {edgeKey && (() => {
          const env = `ROLE=edge\nEDGE_ID=${edgeKey.id}\nAGENT_SECRET=${edgeKey.secret}`;
          return (
            <div className="space-y-3 text-sm">
              <p className="text-muted">엣지 VPS(Ubuntu 24.04)에서 설치 스크립트를 실행하고, 아래 값을 /etc/aude/net.env 에 넣어요. 키는 지금 한 번만 보여요.</p>
              <pre className="overflow-x-auto rounded-2xl bg-black/40 p-4 text-xs">{`sudo ROLE=edge bash install-net-agent.sh`}</pre>
              <pre className="overflow-x-auto rounded-2xl bg-black/40 p-4 text-xs">{env}</pre><Copy text={env} />
              <p className="text-xs text-muted">BGP 값(BGP_LOCAL_AS · BGP_NEIGHBOR · BGP_PASSWORD 등)은 VPS 업체의 BGP 설정 화면에 나온 대로 넣어요. 그다음 대역의 &apos;알리기&apos; 에서 이 엣지를 골라요.</p>
            </div>
          );
        })()}
      </Modal>
      <Modal open={!!secret} onClose={() => setSecret(null)} title="에이전트 키">
        {secret && <div className="space-y-3 text-sm"><p className="text-muted">지금 한 번만 보여요. /etc/aude/net.env 에 넣어 주세요.</p><pre className="overflow-x-auto rounded-2xl bg-black/40 p-4 text-xs">{`NODE_ID=${secret.nodeId}\nAGENT_SECRET=${secret.secret}`}</pre><Copy text={`NODE_ID=${secret.nodeId}\nAGENT_SECRET=${secret.secret}`} /></div>}
      </Modal>
    </div>
  );
}

function AnnounceButton({ p, nodes, edges, onSave }: { p: Prefix; nodes: Node[]; edges: Edge[]; onSave: (v: { edgeId: string | null; nodeId: string | null; announce: boolean }) => void }) {
  const [open, setOpen] = useState(false);
  const [where, setWhere] = useState(p.edgeId ? `e:${p.edgeId}` : p.nodeId ? `n:${p.nodeId}` : "");
  const [on, setOn] = useState(p.announce);
  return (
    <>
      <button className="text-accent" onClick={() => setOpen(true)}>알리기</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`${p.cidr} 알리기`}>
        <div className="space-y-4">
          <Field label="알리는 곳" hint="엣지를 고르면 이 대역에서 나눈 노드들이 모두 그 엣지로 이어져요.">
            <Select value={where} onChange={(e) => setWhere(e.target.value)} placeholder="고르기">
              <option value="">없음</option>
              {edges.map((e) => <option key={e.id} value={`e:${e.id}`}>엣지 · {e.name}</option>)}
              {nodes.map((n) => <option key={n.id} value={`n:${n.id}`}>노드 · {n.name} (직접 BGP)</option>)}
            </Select>
          </Field>
          <Field label="BGP 로 알리기"><Select value={on ? "1" : "0"} onChange={(e) => setOn(e.target.value === "1")}><option value="1">알림</option><option value="0">알리지 않음</option></Select></Field>
          <div className="flex justify-end"><Button onClick={() => { onSave({ edgeId: where.startsWith("e:") ? where.slice(2) : null, nodeId: where.startsWith("n:") ? where.slice(2) : null, announce: on }); setOpen(false); }}>저장</Button></div>
        </div>
      </Modal>
    </>
  );
}

function AddEdge({ open, busy, onClose, onSave }: { open: boolean; busy: boolean; onClose: () => void; onSave: (v: { name: string; host: string; port: number }) => void }) {
  const [f, setF] = useState({ name: "", host: "", port: "51821" });
  return (
    <Modal open={open} onClose={onClose} title="엣지 추가">
      <div className="space-y-4">
        <Field label="이름"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="예: 서울 엣지" /></Field>
        <Field label="공인 IP 또는 주소" hint="집 서버가 WireGuard 로 붙을 주소예요."><Input value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} placeholder="203.0.113.10" /></Field>
        <Field label="WireGuard 포트"><Input type="number" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} /></Field>
        <div className="flex justify-end"><Button loading={busy} disabled={!f.name.trim() || !f.host.trim()} onClick={() => onSave({ name: f.name, host: f.host, port: Number(f.port) || 51821 })}>추가</Button></div>
      </div>
    </Modal>
  );
}

function Carve({ p, nodes, busy, onClose, onSave }: { p: Prefix; nodes: Node[]; busy: boolean; onClose: () => void; onSave: (v: { len: number; purpose: string; nodeId: string | null; count: number }) => void }) {
  const base = Number(p.cidr.split("/")[1]);
  const [purpose, setPurpose] = useState("servers");
  const [len, setLen] = useState(String(Math.min(64, Math.max(base + 1, 56))));
  const [node, setNode] = useState(nodes[0]?.id ?? "");
  const [count, setCount] = useState("1");
  const lens = Array.from({ length: 64 - base }, (_, i) => base + 1 + i);
  return (
    <Modal open onClose={onClose} title={`${p.cidr} 나누기`}>
      <div className="space-y-4">
        <Field label="쓰임새"><Select value={purpose} onChange={(e) => { setPurpose(e.target.value); if (e.target.value === "docker") setLen("64"); }}>{["servers", "docker", "tunnels"].map((x) => <option key={x} value={x}>{PURPOSE[x]}</option>)}</Select></Field>
        <Field label="크기"><Select value={len} onChange={(e) => setLen(e.target.value)}>{lens.map((l) => <option key={l} value={l}>/{l}</option>)}</Select></Field>
        <Field label="맡길 노드"><Select value={node} onChange={(e) => setNode(e.target.value)}>{nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select></Field>
        <Field label="몇 개"><Input type="number" min={1} max={64} value={count} onChange={(e) => setCount(e.target.value)} /></Field>
        <div className="flex justify-end"><Button loading={busy} onClick={() => onSave({ len: Number(len), purpose, nodeId: node || null, count: Number(count) || 1 })}>나누기</Button></div>
      </div>
    </Modal>
  );
}
