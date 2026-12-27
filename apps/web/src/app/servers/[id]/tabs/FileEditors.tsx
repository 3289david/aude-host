"use client";
// 자주 고치는 설정 파일을 쉬운 화면으로: 플레이어 목록은 사람으로, server.properties 는 항목으로
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { toast, cx } from "@/components/ui";
import { RowButton } from "@/components/FileIcon";

/** 알려진 파일의 쉬운 이름 */
const KNOWN: Record<string, [string, string]> = {
  "server.properties": ["서버 설정", "인원 · 게임 모드 · 난이도"],
  "ops.json": ["관리자 (OP)", "명령어를 쓸 수 있는 사람"],
  "whitelist.json": ["화이트리스트", "들어올 수 있는 사람"],
  "banned-players.json": ["차단한 플레이어", "들어오지 못하는 사람"],
  "banned-ips.json": ["차단한 IP", "들어오지 못하는 주소"],
  "usercache.json": ["들어온 사람 기록", "한 번이라도 들어온 사람"],
  "eula.txt": ["마크 약관 동의", ""],
  "bukkit.yml": ["Bukkit 설정", ""],
  "spigot.yml": ["Spigot 설정", ""],
  "paper-global.yml": ["Paper 설정", ""],
  "paper-world-defaults.yml": ["Paper 월드 설정", ""],
  "purpur.yml": ["Purpur 설정", ""],
  "commands.yml": ["명령어 별명", ""],
  "permissions.yml": ["권한", ""],
  "help.yml": ["도움말", ""],
  "server-icon.png": ["서버 아이콘", ""],
  "package.json": ["Node.js 패키지", ""],
  "requirements.txt": ["파이썬 패키지", ""],
  ".env": ["환경변수", "토큰 · 비밀 값"],
  "latest.log": ["최근 로그", ""],
};

const FOLDER_HINT: Record<string, string> = {
  plugins: "플러그인을 넣는 곳", mods: "모드를 넣는 곳", world: "월드 (건물과 땅)", world_nether: "네더 월드", world_the_end: "엔드 월드",
  logs: "서버 기록이 쌓이는 곳", config: "모드 · 서버의 자세한 설정", backups: "백업", src: "코드", node_modules: "설치한 패키지 (건드리지 않아도 돼요)",
  cache: "임시 파일", libraries: "서버가 쓰는 파일", versions: "서버가 쓰는 파일", "crash-reports": "멈췄을 때 남은 기록", datapacks: "데이터팩",
};
/** 맨 위 폴더에서 접어 둘 파일: 서버가 알아서 쓰는 것들 */
export const SYSTEM = /^(cache|libraries|versions|\.paper|\.paper-remapped|\.fabric|\.cache|\.mixin\.out|debug|usercache\.json|version_history\.json|help\.yml|permissions\.yml|\.console_history|wepif\.yml|.*\.jar|.*\.lock)$/i;

/** 목록에 보일 이름: 아는 파일은 쉬운 이름, 나머지는 확장자를 작게 */
export function displayName(name: string, folder: boolean): { title: string; ext: string; hint: string } {
  const k = KNOWN[name];
  if (k) return { title: k[0], ext: name, hint: k[1] };
  if (folder) return { title: name, ext: "", hint: FOLDER_HINT[name.toLowerCase()] ?? "폴더" };
  const m = name.match(/^(.+?)(\.(?:tar\.gz|[a-z0-9]{1,8}))$/i);
  return m ? { title: m[1]!, ext: m[2]!.slice(1).toUpperCase(), hint: "" } : { title: name, ext: "", hint: "" };
}

export const hasFriendly = (path: string) => /(^|\/)(server\.properties|ops\.json|whitelist\.json|banned-players\.json|banned-ips\.json|usercache\.json|eula\.txt)$/.test(path);

type P = { serverId: string; path: string; content: string; canWrite: boolean; save: (content: string, msg?: string) => Promise<void> };

export function FriendlyEditor(p: P) {
  const base = p.path.split("/").pop()!;
  if (base === "server.properties") return <Properties {...p} />;
  if (base === "ops.json" || base === "whitelist.json" || base === "banned-players.json" || base === "usercache.json") return <PlayerList {...p} kind={base.replace(".json", "") as Kind} />;
  if (base === "banned-ips.json") return <IpList {...p} />;
  if (base === "eula.txt") return <Eula {...p} />;
  return null;
}

// ───────── 플레이어 목록 ─────────
type Kind = "ops" | "whitelist" | "banned-players" | "usercache";
type Entry = { uuid?: string; name: string; level?: number; reason?: string; created?: string };
const ADD: Record<Kind, [string, string] | null> = { ops: ["op", "deop"], whitelist: ["whitelist add", "whitelist remove"], "banned-players": ["ban", "pardon"], usercache: null };
const WORD: Record<Kind, string> = { ops: "관리자로 추가", whitelist: "화이트리스트에 추가", "banned-players": "차단하기", usercache: "" };

function parse(content: string): Entry[] {
  try { const v = JSON.parse(content || "[]"); return Array.isArray(v) ? v.filter((x) => x && typeof x.name === "string") : []; } catch { return []; }
}

function PlayerList({ serverId, content, canWrite, save, kind }: P & { kind: Kind }) {
  const [list, setList] = useState(() => parse(content));
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const cmd = ADD[kind];
  // 켜져 있으면 명령어로(서버가 바로 알아듣는다), 꺼져 있으면 파일을 고친다
  const command = async (c: string) => { await api(`/api/servers/${serverId}/command`, { body: { command: c } }); };
  const add = async () => {
    const n = name.trim();
    if (!/^[A-Za-z0-9_]{2,16}$/.test(n) || !cmd) return toast.err(new Error("마크 닉네임을 정확히 적어 주세요."));
    setBusy(true);
    try { await command(`${cmd[0]} ${n}`); setList((v) => [...v, { name: n, level: kind === "ops" ? 4 : undefined }]); setName(""); toast.ok(kind === "banned-players" ? `${n} 님을 차단했어요.` : `${n} 님을 추가했어요.`); }
    catch { toast.err(new Error("서버를 켠 뒤에 추가할 수 있어요.")); }
    finally { setBusy(false); }
  };
  const remove = async (e: Entry) => {
    if (!cmd) return;
    setBusy(true);
    const next = list.filter((x) => x !== e);
    try {
      try { await command(`${cmd[1]} ${e.name}`); } catch { await save(JSON.stringify(next, null, 2)); }
      setList(next); toast.ok(`${e.name} 님을 뺐어요.`);
    } catch (err) { toast.err(err); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {canWrite && cmd && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="마크 닉네임" maxLength={16}
            className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-black/30 px-4 py-3 outline-none focus:border-accent" />
          <button disabled={busy || name.trim().length < 2} className={cx("rounded-full px-5 py-3 text-sm font-bold disabled:opacity-40", kind === "banned-players" ? "bg-bad text-white" : "bg-white text-[#05060a]")}>{WORD[kind]}</button>
        </form>
      )}
      {list.length === 0 ? <p className="rounded-2xl bg-white/[0.03] p-6 text-center text-sm text-muted">아직 아무도 없어요.</p> : (
        <div className="grid gap-2 sm:grid-cols-2">
          {list.map((e) => (
            <div key={(e.uuid ?? "") + e.name} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" src={`https://mc-heads.net/avatar/${encodeURIComponent(e.name)}/40`} alt="" className="h-10 w-10 rounded-lg bg-white/5" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{e.name}</div>
                <div className="truncate text-xs text-muted">{kind === "ops" ? `권한 ${e.level ?? 4}단계` : e.reason ? e.reason : kind === "usercache" ? "들어온 적 있어요" : ""}</div>
              </div>
              {canWrite && cmd && <RowButton icon="x" tone="bad" disabled={busy} onClick={() => void remove(e)}>빼기</RowButton>}
            </div>
          ))}
        </div>
      )}
      {cmd && <p className="text-xs text-muted">서버가 켜져 있으면 바로 적용돼요.</p>}
    </div>
  );
}

function IpList({ content, canWrite, save }: P) {
  const [list, setList] = useState<{ ip: string; reason?: string }[]>(() => { try { const v = JSON.parse(content || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } });
  return list.length === 0 ? <p className="rounded-2xl bg-white/[0.03] p-6 text-center text-sm text-muted">차단한 주소가 없어요.</p> : (
    <div className="space-y-2">
      {list.map((x) => (
        <div key={x.ip} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-2.5">
          <span className="flex-1 font-mono font-bold">{x.ip}</span><span className="text-xs text-muted">{x.reason}</span>
          {canWrite && <RowButton icon="x" tone="bad" onClick={async () => { const next = list.filter((y) => y !== x); await save(JSON.stringify(next, null, 2), "풀었어요. 서버를 다시 켜면 적용돼요."); setList(next); }}>풀기</RowButton>}
        </div>
      ))}
    </div>
  );
}

function Eula({ content, canWrite, save }: P) {
  const on = /eula\s*=\s*true/i.test(content);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-5 py-4">
      <span className={cx("font-bold", on ? "text-ok" : "text-warn")}>{on ? "약관에 동의했어요" : "아직 동의하지 않았어요"}</span>
      {canWrite && !on && <button onClick={() => void save("eula=true\n", "동의했어요.")} className="rounded-full bg-ok px-5 py-2.5 text-sm font-bold text-[#05060a]">동의하기</button>}
    </div>
  );
}

// ───────── server.properties ─────────
type Field = { key: string; label: string; hint?: string } & ({ type: "bool" } | { type: "num"; min?: number; max?: number } | { type: "text" } | { type: "pick"; options: [string, string][] });
const FIELDS: { group: string; items: Field[] }[] = [
  { group: "기본", items: [
    { key: "motd", label: "서버 소개 문구", hint: "서버 목록에 보이는 글", type: "text" },
    { key: "max-players", label: "최대 인원", type: "num", min: 1, max: 1000 },
    { key: "gamemode", label: "게임 모드", type: "pick", options: [["survival", "서바이벌"], ["creative", "크리에이티브"], ["adventure", "모험"], ["spectator", "관전"]] },
    { key: "difficulty", label: "난이도", type: "pick", options: [["peaceful", "평화로움"], ["easy", "쉬움"], ["normal", "보통"], ["hard", "어려움"]] },
    { key: "hardcore", label: "하드코어", hint: "죽으면 관전 모드", type: "bool" },
  ] },
  { group: "들어오기", items: [
    { key: "white-list", label: "화이트리스트만 들어오기", type: "bool" },
    { key: "online-mode", label: "정품만 들어오기", hint: "끄면 정품이 아닌 계정도 들어와요", type: "bool" },
    { key: "pvp", label: "PvP (서로 공격)", type: "bool" },
    { key: "allow-flight", label: "비행 허용", hint: "날개 · 비행 플러그인을 쓰면 켜 주세요", type: "bool" },
  ] },
  { group: "월드", items: [
    { key: "view-distance", label: "시야 거리", hint: "낮을수록 가벼워요 (기본 10)", type: "num", min: 2, max: 32 },
    { key: "simulation-distance", label: "움직이는 거리", hint: "낮을수록 가벼워요 (기본 10)", type: "num", min: 2, max: 32 },
    { key: "spawn-protection", label: "스폰 보호 칸", hint: "OP 가 아니면 스폰 근처를 못 부숴요", type: "num", min: 0, max: 1000 },
    { key: "spawn-monsters", label: "몬스터 나오기", type: "bool" },
    { key: "allow-nether", label: "네더 가기", type: "bool" },
    { key: "enable-command-block", label: "명령 블록", type: "bool" },
    { key: "level-seed", label: "월드 시드", hint: "새 월드를 만들 때만 적용돼요", type: "text" },
  ] },
];
const KNOWN_KEYS = new Set(FIELDS.flatMap((g) => g.items.map((f) => f.key)));

function Properties({ content, canWrite, save }: P) {
  const lines = useMemo(() => content.split(/\r?\n/), [content]);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(lines.filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])));
  const [more, setMore] = useState(false);
  const [dirty, setDirty] = useState(false);
  const set = (k: string, v: string) => { setVals((x) => ({ ...x, [k]: v })); setDirty(true); };
  const build = () => {
    const seen = new Set<string>();
    const out = lines.map((l) => {
      if (!l || l.startsWith("#") || !l.includes("=")) return l;
      const k = l.slice(0, l.indexOf("="));
      seen.add(k);
      return `${k}=${vals[k] ?? ""}`;
    });
    for (const [k, v] of Object.entries(vals)) if (!seen.has(k)) out.push(`${k}=${v}`);
    return out.join("\n");
  };
  const input = "w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
  const other = Object.keys(vals).filter((k) => !KNOWN_KEYS.has(k)).sort();
  return (
    <div className="space-y-6">
      {FIELDS.map((g) => (
        <section key={g.group}>
          <h4 className="mb-2 text-sm font-semibold text-muted">{g.group}</h4>
          <div className="divide-y divide-line rounded-2xl border border-line">
            {g.items.map((f) => {
              const v = vals[f.key] ?? "";
              return (
                <div key={f.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1"><div className="font-semibold">{f.label}</div>{f.hint && <div className="text-xs text-muted">{f.hint}</div>}</div>
                  <div className={f.type === "pick" ? "w-full sm:w-auto" : "w-full sm:w-56"}>
                    {f.type === "bool" ? (
                      <button type="button" role="switch" aria-checked={v === "true"} disabled={!canWrite} onClick={() => set(f.key, v === "true" ? "false" : "true")}
                        className={cx("relative ml-auto block h-7 w-12 rounded-full transition", v === "true" ? "bg-accent" : "bg-white/15")}>
                        <span className={cx("absolute top-1 h-5 w-5 rounded-full bg-white transition-all", v === "true" ? "left-6" : "left-1")} />
                      </button>
                    ) : f.type === "pick" ? (
                      <div className="flex flex-wrap justify-end gap-1">
                        {f.options.map(([val, lab]) => <button key={val} type="button" disabled={!canWrite} onClick={() => set(f.key, val)} className={cx("rounded-full px-3 py-1.5 text-xs font-semibold transition", v === val ? "bg-white text-[#05060a]" : "border border-white/15 text-white/70 hover:border-white/40")}>{lab}</button>)}
                      </div>
                    ) : (
                      <input className={input} disabled={!canWrite} type={f.type === "num" ? "number" : "text"} min={f.type === "num" ? f.min : undefined} max={f.type === "num" ? f.max : undefined} value={v} onChange={(e) => set(f.key, e.target.value)} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <section>
        <button type="button" onClick={() => setMore((x) => !x)} className="text-sm font-semibold text-muted hover:text-white">{more ? "그 밖의 설정 접기" : `그 밖의 설정 ${other.length}개 보기`}</button>
        {more && (
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {other.map((k) => <label key={k} className="block"><span className="text-xs text-muted">{k}</span><input className={input} disabled={!canWrite} value={vals[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></label>)}
          </div>
        )}
      </section>
      {canWrite && (
        <div className="sticky bottom-0 flex items-center justify-end gap-3 border-t border-line bg-panel/95 py-3 backdrop-blur">
          <span className="text-xs text-muted">{dirty ? "저장하고 서버를 다시 켜면 적용돼요." : ""}</span>
          <button disabled={!dirty} onClick={() => void save(build(), "저장했어요. 서버를 다시 켜면 적용돼요.").then(() => setDirty(false))} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">저장</button>
        </div>
      )}
    </div>
  );
}
