"use client";
import { useState } from "react";
import { api, bytes, dt } from "@/lib/api";
import { Button, Card, Input, Select, Textarea, Field, Loading, useApi, useAction, Badge, Modal, Empty, StatusBadge, Tabs } from "@/components/ui";
import type { TabProps } from "../types";

type Hit = { project_id: string; title: string; description: string; downloads: number; icon_url: string | null; versions: string[] };
type Ver = { id: string; name: string; version: string; gameVersions: string[]; loaders: string[]; date: string };
type Job = { id: string; prompt: string; status: string; log: string; createdAt: string };

export function Plugins({ s }: TabProps) {
  const [sub, setSub] = useState<"search" | "installed" | "modpack">("search");
  return (
    <div className="space-y-4">
      <Tabs value={sub} onChange={setSub} tabs={[{ id: "search", label: "검색 · 설치" }, { id: "installed", label: "설치됨" }, { id: "modpack", label: "모드팩" }]} />
      {sub === "search" && <Search s={s} type={undefined} />}
      {sub === "installed" && <Installed s={s} />}
      {sub === "modpack" && <Search s={s} type="modpack" />}
    </div>
  );
}

function Search({ s, type }: { s: TabProps["s"]; type?: "modpack" }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [gv, setGv] = useState("");
  const url = type === "modpack" ? `https://api.modrinth.com/v2/search?query=${encodeURIComponent(query)}&limit=20&facets=${encodeURIComponent(JSON.stringify([["project_type:modpack"], ...(gv ? [[`versions:${gv}`]] : [])]))}` : `/api/servers/${s.id}/mc/plugins?q=${encodeURIComponent(query)}${gv ? `&version=${gv}` : ""}`;
  const res = useApi<{ hits: Hit[]; loader?: string }>(url, [url]);
  const [proj, setProj] = useState<Hit | null>(null);
  const vers = useApi<Ver[]>(proj ? `/api/servers/${s.id}/mc/plugin-versions?project=${proj.project_id}${type === "modpack" ? "&all=1" : ""}${gv ? `&version=${gv}` : ""}` : null, [proj?.project_id, gv]);
  const { busy, run } = useAction();
  const [logs, setLogs] = useState<string[]>([]);
  return (
    <Card title={type === "modpack" ? "Modrinth 모드팩" : `Modrinth ${res.data?.loader ? `(${res.data.loader})` : ""}`}>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="검색어" /><Input value={gv} onChange={(e) => setGv(e.target.value)} placeholder="MC 버전 (예: 1.21.4)" className="max-w-40" /><Button>검색</Button></form>
      {type === "modpack" && <p className="mt-2 text-xs text-warn">모드팩 설치는 서버를 끄고 mods/설정 파일을 덮어씁니다. 먼저 백업하세요. Forge/NeoForge 모드팩은 서버 템플릿이 해당 로더 에그여야 합니다.</p>}
      {!res.data ? <Loading error={res.error} /> : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {res.data.hits.map((h) => (
            <button key={h.project_id} onClick={() => setProj(h)} className="flex gap-3 rounded-lg border border-line p-3 text-left hover:bg-panel2">
              {h.icon_url ? <img src={h.icon_url} alt="" className="h-10 w-10 rounded" /> : <div className="h-10 w-10 rounded bg-line" />}
              <span className="min-w-0"><b className="block truncate">{h.title}</b><span className="line-clamp-2 text-xs text-muted">{h.description}</span><span className="text-xs text-muted">{h.downloads.toLocaleString()} 다운로드</span></span>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!proj} onClose={() => { setProj(null); setLogs([]); }} title={proj?.title ?? ""}>
        {!vers.data ? <Loading error={vers.error} /> : vers.data.length === 0 ? <Empty>이 서버와 호환되는 버전이 없습니다.</Empty> : (
          <div className="space-y-2">
            {vers.data.map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-3 rounded-lg bg-panel2 px-3 py-2 text-sm">
                <span><b>{v.version}</b> <span className="text-xs text-muted">{v.gameVersions.slice(-3).join(", ")} · {v.loaders.join(", ")} · {dt(v.date)}</span></span>
                <Button size="sm" loading={busy === v.id} onClick={() => run(v.id, async () => {
                  if (type === "modpack") { if (!confirm("모드팩을 설치할까요? 기존 mods 와 설정이 덮어써집니다.")) return; const r = await api<{ logs: string[] }>(`/api/servers/${s.id}/mc/modpack`, { body: { versionId: v.id } }); setLogs(r.logs); }
                  else await api(`/api/servers/${s.id}/mc/install`, { body: { versionId: v.id } });
                }, type === "modpack" ? "모드팩을 설치했습니다." : "설치했습니다. 서버를 재시작하세요.")}>설치</Button>
              </div>
            ))}
            {logs.length > 0 && <pre className="mt-3 max-h-48 overflow-auto rounded bg-bg p-3 text-xs">{logs.join("\n")}</pre>}
          </div>
        )}
      </Modal>
    </Card>
  );
}

function Installed({ s }: { s: TabProps["s"] }) {
  const d = useApi<{ loader: string; installed: { name: string; size: number }[] }>(`/api/servers/${s.id}/mc/plugins?installed=1`);
  const { run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const dir = ["fabric", "forge", "neoforge", "quilt"].includes(d.data.loader) ? "/mods" : "/plugins";
  return (
    <Card title={`설치됨 · ${d.data.loader}`}>
      {d.data.installed.length === 0 ? <Empty>{dir} 폴더에 jar 가 없습니다.</Empty> : d.data.installed.map((p) => (
        <div key={p.name} className="flex justify-between border-b border-line py-2 text-sm last:border-0"><span>{p.name} <span className="text-xs text-muted">{bytes(p.size)}</span></span><button className="text-xs text-bad" onClick={() => { if (confirm(`${p.name} 을 삭제할까요?`)) void run("rm", async () => { await api(`/api/servers/${s.id}/files/action`, { body: { action: "delete", root: dir, files: [p.name] } }); await d.reload(); }); }}>삭제</button></div>
      ))}
    </Card>
  );
}
