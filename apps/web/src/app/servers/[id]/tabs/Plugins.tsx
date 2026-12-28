"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, bytes } from "@/lib/api";
import { Button, Card, Input, Select, Loading, useApi, useAction, Modal, Empty, Tabs, ask, toast } from "@/components/ui";
import type { TabProps } from "../types";
import { Starter } from "./Starter";
import { FileIcon, RowButton } from "@/components/FileIcon";

type Hit = { project_id: string; title: string; description: string; downloads: number; icon_url: string | null; versions: string[] };
type Ver = { id: string; name: string; version: string; gameVersions: string[]; loaders: string[]; date: string };

/** 지원하는 로더 7가지: 플러그인 3 + 모드 4 */
const MOD_LOADERS = ["fabric", "forge", "neoforge", "quilt"];
const LOADER_NAME: Record<string, string> = { paper: "Paper", purpur: "Purpur", spigot: "Spigot", fabric: "Fabric", forge: "Forge", neoforge: "NeoForge", quilt: "Quilt" };

/** 마크 버전 순서 (1.21.4 > 1.21 > 1.20.6) */
const cmpMc = (a: string, b: string) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (y[i] ?? 0) - (x[i] ?? 0); if (d) return d; }
  return 0;
};

export function Plugins({ s }: TabProps) {
  const loader = (s.mcLoader ?? s.egg?.variant ?? "").toLowerCase();
  const mod = MOD_LOADERS.includes(loader);
  const word = mod ? "모드" : "플러그인";
  // 플러그인 서버에는 모드팩 탭이 없다 (모드팩은 모드 로더에서만)
  const plug = ["paper", "purpur", "spigot", "folia"].includes(loader);
  const tabs = [...(plug ? [{ id: "starter" as const, label: "추천" }] : []), { id: "search" as const, label: `${word} 찾기 · 설치` }, { id: "installed" as const, label: `설치된 ${word}` }, ...(mod ? [{ id: "modpack" as const, label: "모드팩" }] : [])];
  const [sub, setSub] = useState<"starter" | "search" | "installed" | "modpack">(plug ? "starter" : "search");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={sub} onChange={setSub} tabs={tabs} />
        {LOADER_NAME[loader] && <span className="ml-auto rounded-full bg-white/[0.06] px-3 py-1 text-xs text-muted">이 서버: {LOADER_NAME[loader]}</span>}
      </div>
      {sub === "starter" && <Starter s={s} reload={async () => undefined} />}
      {sub !== "starter" && s.permissions["files.write"] && <JarUpload s={s} mod={mod} word={word} onDone={() => setSub("installed")} />}
      {sub === "search" && <Search s={s} word={word} />}
      {sub === "installed" && <Installed s={s} mod={mod} word={word} />}
      {sub === "modpack" && mod && <Search s={s} word="모드팩" modpack />}
    </div>
  );
}

function Search({ s, word, modpack }: { s: TabProps["s"]; word: string; modpack?: boolean }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [gv, setGv] = useState("");
  const games = useApi<{ versions: string[] }>(`/api/servers/${s.id}/mc/game-versions`);
  // 모드팩도 우리 서버를 거쳐 Modrinth 에서 찾는다 (브라우저에서 바로 부르면 막혀요)
  const url = `/api/servers/${s.id}/mc/plugins?q=${encodeURIComponent(query)}${modpack ? "&type=modpack" : ""}${gv ? `&version=${gv}` : ""}`;
  const res = useApi<{ hits: Hit[]; loader?: string }>(url, [url]);
  const [proj, setProj] = useState<Hit | null>(null);
  return (
    <Card title={`${word} 찾기`}>
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`${word} 이름`} className="min-w-0 flex-1 max-sm:basis-full" />
        {/* 마크 버전: 드롭다운 */}
        <div className="min-w-32 flex-1 sm:w-40 sm:flex-none"><Select value={gv} onChange={(e) => setGv(e.target.value)}><option value="">모든 버전</option>{(games.data?.versions ?? []).map((v) => <option key={v} value={v}>{v}</option>)}</Select></div>
        <Button>검색</Button>
      </form>
      {modpack && <p className="mt-2 text-xs text-warn">설치하면 서버를 끄고 모드 · 설정을 바꿔요. 먼저 백업해 두세요.</p>}
      {!res.data ? <Loading error={res.error} /> : res.data.hits.length === 0 ? <div className="mt-4"><Empty>{query ? `"${query}" 와 맞는 ${word === "모드" ? "모드가" : "플러그인이"} 없어요.` : `${word === "모드" ? "모드" : "플러그인"}를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.`}</Empty></div> : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {res.data.hits.map((h) => (
            <button key={h.project_id} onClick={() => setProj(h)} className="flex gap-3 rounded-2xl border border-line p-3 text-left transition hover:border-white/30 hover:bg-white/[0.03]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {h.icon_url ? <img loading="lazy" decoding="async" src={h.icon_url} alt="" className="h-11 w-11 shrink-0 rounded-lg" /> : <div className="h-11 w-11 shrink-0 rounded-lg bg-line" />}
              <span className="min-w-0"><b className="block truncate">{h.title}</b><span className="line-clamp-2 text-xs text-muted">{h.description}</span><span className="text-xs text-muted">{h.downloads.toLocaleString()} 다운로드</span></span>
            </button>
          ))}
        </div>
      )}
      {proj && <InstallModal s={s} proj={proj} modpack={modpack} word={word} defaultGame={gv} onClose={() => setProj(null)} />}
    </Card>
  );
}

/** 설치 창: ① 마크 버전 → ② 그 버전 안의 빌드 → 설치 */
function InstallModal({ s, proj, modpack, word, defaultGame, onClose }: { s: TabProps["s"]; proj: Hit; modpack?: boolean; word: string; defaultGame: string; onClose: () => void }) {
  const vers = useApi<Ver[]>(`/api/servers/${s.id}/mc/plugin-versions?project=${proj.project_id}${modpack ? "&all=1" : ""}`, [proj.project_id]);
  const games = useMemo(() => [...new Set((vers.data ?? []).flatMap((v) => v.gameVersions))].filter((g) => /^\d+\.\d+(\.\d+)?$/.test(g)).sort(cmpMc), [vers.data]);
  const [game, setGame] = useState("");
  const builds = useMemo(() => (vers.data ?? []).filter((v) => v.gameVersions.includes(game)), [vers.data, game]);
  const [build, setBuild] = useState("");
  const { busy, run } = useAction();
  const [logs, setLogs] = useState<string[]>([]);
  // 처음 고른 것: 검색에서 고른 버전 → 없으면 가장 최신 / 빌드는 그 버전의 가장 최신
  useEffect(() => { if (games.length && !games.includes(game)) setGame(games.includes(defaultGame) ? defaultGame : games[0]!); }, [games]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setBuild(builds[0]?.id ?? ""); }, [builds]);
  const install = () => run("i", async () => {
    if (modpack) {
      if (!await ask.confirm("모드팩을 설치할까요? 지금 있는 모드와 설정이 바뀌어요.")) return;
      const r = await api<{ logs: string[] }>(`/api/servers/${s.id}/mc/modpack`, { body: { versionId: build } }); setLogs(r.logs); toast.ok("모드팩을 설치했어요.");
    } else {
      await api(`/api/servers/${s.id}/mc/install`, { body: { versionId: build } }); toast.ok(`${word}을(를) 설치했어요. 서버를 다시 켜면 적용돼요.`); onClose();
    }
  });
  return (
    <Modal open onClose={onClose} title={proj.title}>
      {!vers.data ? <Loading error={vers.error} /> : games.length === 0 ? <Empty>이 서버에 맞는 버전이 없어요.</Empty> : (
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 text-sm font-semibold">① 마인크래프트 버전</div>
            <Select value={game} onChange={(e) => setGame(e.target.value)}>{games.map((g) => <option key={g} value={g}>{g}</option>)}</Select>
          </div>
          <div>
            <div className="mb-1.5 text-sm font-semibold">② {word} 버전 <span className="font-normal text-muted">· {builds.length}개</span></div>
            <Select value={build} onChange={(e) => setBuild(e.target.value)}>{builds.map((v, i) => <option key={v.id} value={v.id}>{v.version}{i === 0 ? " (최신)" : ""}</option>)}</Select>
          </div>
          <Button className="w-full" disabled={!build} loading={busy === "i"} onClick={() => void install()}>설치하기</Button>
          {logs.length > 0 && <pre className="max-h-48 overflow-auto rounded-xl bg-bg p-3 text-xs">{logs.join("\n")}</pre>}
        </div>
      )}
    </Modal>
  );
}

function Installed({ s, mod, word }: { s: TabProps["s"]; mod: boolean; word: string }) {
  const d = useApi<{ loader: string; installed: { name: string; size: number }[] }>(`/api/servers/${s.id}/mc/plugins?installed=1`);
  const { run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const dir = mod || MOD_LOADERS.includes(d.data.loader) ? "/mods" : "/plugins";
  return (
    <Card title={`설치된 ${word}`}>
      {d.data.installed.length === 0 ? <Empty>아직 설치한 {word === "모드" ? "모드가" : "플러그인이"} 없어요.</Empty> : d.data.installed.map((p) => (
        <div key={p.name} className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-sm last:border-0">
          <span className="flex min-w-0 items-center gap-3"><FileIcon name={p.name} size={26} /><span className="min-w-0 truncate">{p.name.replace(/\.jar$/i, "")} <span className="text-xs text-muted">{bytes(p.size)}</span></span></span>
          <RowButton icon="trash" tone="bad" onClick={async () => { if (await ask.confirm(`${p.name} 을(를) 지울까요?`)) void run("rm", async () => { await api(`/api/servers/${s.id}/files/action`, { body: { action: "delete", root: dir, files: [p.name] } }); await d.reload(); }, "지웠어요. 서버를 다시 켜면 빠져요."); }}>삭제</RowButton>
        </div>
      ))}
    </Card>
  );
}

/** 내 컴퓨터의 .jar 를 올리면 plugins (모드 서버면 mods) 폴더로 바로 들어간다 */
function JarUpload({ s, mod, word, onDone }: { s: TabProps["s"]; mod: boolean; word: string; onDone: () => void }) {
  const pick = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const { busy, run } = useAction();
  const dir = mod ? "/mods" : "/plugins";
  const up = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => /\.(jar|zip)$/i.test(f.name));
    if (!files.length) return toast.err(new Error(".jar 파일만 올릴 수 있어요."));
    void run("up", async () => {
      const u = await api<{ url: string }>(`/api/servers/${s.id}/files/upload?dir=${encodeURIComponent(dir)}`);
      const form = new FormData();
      for (const f of files) form.append("files", f);
      const res = await fetch(u.url, { method: "POST", body: form });
      if (!res.ok) throw new Error(`올리지 못했어요 (${res.status})`);
      onDone();
    }, `${files.length}개를 ${dir.slice(1)} 폴더에 넣었어요. 서버를 다시 켜면 적용돼요.`);
  };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); up(e.dataTransfer.files); }}
      className={`flex flex-wrap items-center gap-3 rounded-2xl border-2 border-dashed px-5 py-4 transition ${drag ? "border-accent bg-accent/10" : "border-white/15"}`}>
      <FileIcon name="a.jar" size={30} />
      <div className="min-w-0 flex-1"><div className="font-semibold">{word} 파일 올리기</div><div className="text-sm text-muted">.jar 를 끌어다 놓으면 {dir.slice(1)} 폴더에 바로 들어가요.</div></div>
      <RowButton icon="upload" tone="accent" disabled={busy === "up"} onClick={() => pick.current?.click()}>{busy === "up" ? "올리는 중…" : "파일 고르기"}</RowButton>
      <input ref={pick} type="file" accept=".jar,.zip" multiple hidden onChange={(e) => { up(e.target.files); e.target.value = ""; }} />
    </div>
  );
}
