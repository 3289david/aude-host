"use client";
// 자주 고치는 설정 파일을 쉬운 화면으로: 플레이어 목록은 사람으로, server.properties 는 항목으로
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { toast, cx } from "@/components/ui";
import { RowButton } from "@/components/FileIcon";

/** 알려진 파일의 쉬운 이름 */
const KNOWN: Record<string, [string, string]> = {
  "server.properties": ["서버 설정", "인원 · 게임 모드 · 난이도"],
  "ops.json": ["관리자 (OP)", "명령어 권한이 있는 플레이어"],
  "whitelist.json": ["화이트리스트", "접속을 허용한 플레이어"],
  "banned-players.json": ["차단한 플레이어", "접속을 막은 플레이어"],
  "banned-ips.json": ["차단한 IP", "접속을 막은 IP"],
  "usercache.json": ["플레이어 기록", "접속한 적 있는 플레이어"],
  "eula.txt": ["마인크래프트 약관", "동의 여부"],
  "bukkit.yml": ["Bukkit 설정", "몹 수 · 청크 · 저장 주기"],
  "spigot.yml": ["Spigot 설정", "안내 문구 · 엔티티 범위"],
  "paper-global.yml": ["Paper 전체 설정", "서버 전체에 적용"],
  "paper-world-defaults.yml": ["Paper 월드 설정", "모든 월드의 기본값"],
  "purpur.yml": ["Purpur 설정", "추가 게임 기능"],
  "commands.yml": ["명령어 설정", "명령어 단축 이름"],
  "permissions.yml": ["권한 설정", "기본 권한 묶음"],
  "help.yml": ["도움말 설정", "/help 에 나오는 내용"],
  "server-icon.png": ["서버 아이콘", "서버 목록에 보이는 그림"],
  "package.json": ["패키지 목록", "Node.js 가 쓰는 라이브러리"],
  "requirements.txt": ["패키지 목록", "파이썬이 쓰는 라이브러리"],
  ".env": ["환경 변수", "토큰 · 비밀번호"],
  "latest.log": ["최근 로그", "마지막으로 켰을 때의 기록"],
};

/** 폴더 설명 */
const FOLDER: [RegExp, string][] = [
  [/^plugins$/i, "플러그인과 플러그인 설정"], [/^mods$/i, "모드 파일"], [/^world$/i, "기본 월드"], [/^world_nether$/i, "네더 월드"], [/^world_the_end$/i, "엔드 월드"],
  [/^logs$/i, "서버 로그"], [/^config$/i, "서버 · 모드 설정"], [/^crash-reports$/i, "비정상 종료 기록"], [/^datapacks$/i, "데이터팩"], [/^resourcepacks$/i, "리소스팩"],
  [/^libraries$/i, "서버 실행에 필요한 파일"], [/^versions$/i, "서버 실행에 필요한 파일"], [/^(cache|\.cache)$/i, "임시 파일"], [/^\.paper(-remapped)?$/i, "Paper 가 만든 파일"], [/^\.fabric$/i, "Fabric 이 만든 파일"],
  [/^playerdata$/i, "플레이어 위치 · 인벤토리"], [/^region$/i, "월드 지형"], [/^entities$/i, "몹 · 엔티티"], [/^stats$/i, "플레이어 통계"], [/^advancements$/i, "발전 과제"], [/^poi$/i, "마을 · 작업대 위치"], [/^data$/i, "지도 · 습격 정보"], [/^DIM-1$/i, "네더 지형"], [/^DIM1$/i, "엔드 지형"],
  [/^node_modules$/i, "설치한 패키지"], [/^src$/i, "소스 코드"], [/^public$/i, "공개 파일"], [/^(dist|build|\.next)$/i, "빌드 결과"], [/^(venv|\.venv|__pycache__|\.local)$/i, "파이썬 실행 환경"], [/^\.git$/i, "Git 기록"], [/^\.npm$/i, "npm 임시 파일"], [/^backups?$/i, "백업"], [/^aude-setup$/i, "설치 때 올린 파일"],
  [/^Essentials$/i, "EssentialsX 설정"], [/^LuckPerms$/i, "LuckPerms 설정"], [/^BlueMap$/i, "실시간 지도 설정"], [/^voicechat$/i, "음성 채팅 설정"], [/^Geyser-Spigot$/i, "베드락 접속 설정"], [/^floodgate$/i, "베드락 로그인 설정"],
];
const folderHint = (name: string, dir: string) => FOLDER.find(([re]) => re.test(name))?.[1] ?? (/^\/plugins$/i.test(dir) ? `${name} 플러그인 설정` : "폴더");
/** 자주 보는 파일 종류 설명 */
const KIND: [RegExp, string][] = [[/\.jar$/i, "실행 파일"], [/\.ya?ml$/i, "설정 파일"], [/\.(json5?|toml|properties|conf|cfg|ini)$/i, "설정 파일"], [/\.(log|log\.gz)$/i, "로그"], [/\.(zip|tar|tgz|gz|rar|7z)$/i, "압축 파일"], [/\.(png|jpe?g|gif|webp|svg|ico)$/i, "이미지"], [/\.(js|mjs|cjs|ts|tsx|py|java|kt|html?|css)$/i, "코드"], [/\.(db|sqlite|mv\.db)$/i, "데이터베이스"], [/\.(sh|bat|cmd)$/i, "실행 스크립트"], [/\.(txt|md)$/i, "문서"]];

/** 목록에 보일 이름: 아는 파일은 쉬운 이름, 나머지는 확장자를 작게 */
export function displayName(name: string, folder: boolean, dir = "/"): { title: string; ext: string; hint: string } {
  const k = KNOWN[name];
  if (k) return { title: k[0], ext: "", hint: k[1] || name };
  if (folder) return { title: name, ext: "", hint: folderHint(name, dir) };
  const m = name.match(/^(.+?)(\.(?:tar\.gz|[a-z0-9]{1,8}))$/i);
  const hint = (/\.jar$/i.test(name) && /^\/(plugins|mods)$/i.test(dir) ? (/mods/i.test(dir) ? "모드" : "플러그인") : KIND.find(([re]) => re.test(name))?.[1]) ?? "파일";
  return m ? { title: m[1]!, ext: m[2]!.slice(1).toUpperCase(), hint } : { title: name, ext: "", hint };
}

export const hasFriendly = (path: string) => /^\/(server\.properties|ops\.json|whitelist\.json|banned-players\.json|banned-ips\.json|usercache\.json|eula\.txt)$/.test(path);

/** save 는 저장됐는지 돌려준다 (안 되면 이유를 화면에 띄운다). changed 는 목록이 바뀐 뒤 파일을 다시 읽게 한다 */
type P = { serverId: string; path: string; content: string; canWrite: boolean; canPlayers: boolean; save: (content: string, msg?: string) => Promise<boolean>; changed: () => void };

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
const ADD: Record<Kind, [string, string] | null> = { ops: ["op", "deop"], whitelist: ["whitelistAdd", "whitelistRemove"], "banned-players": ["ban", "pardon"], usercache: null };
const WORD: Record<Kind, string> = { ops: "관리자로 추가", whitelist: "화이트리스트에 추가", "banned-players": "차단하기", usercache: "" };
const EMPTY: Record<Kind, string> = { ops: "관리자가 없어요.", whitelist: "등록한 플레이어가 없어요.", "banned-players": "차단한 플레이어가 없어요.", usercache: "접속한 플레이어가 없어요." };

function parse(content: string): Entry[] {
  try { const v = JSON.parse(content || "[]"); return Array.isArray(v) ? v.filter((x) => x && typeof x.name === "string") : []; } catch { return []; }
}
const field = "min-w-0 rounded-2xl border border-white/15 bg-black/30 px-4 py-3 outline-none focus:border-accent";
const empty = "rounded-2xl bg-white/[0.03] p-6 text-center text-sm text-muted";

/** 켜져 있으면 바로, 꺼져 있으면 파일에 적는다 (서버가 알아서 고른다) */
const act = (serverId: string, action: string, player: string, reason?: string) => api<{ live: boolean; name: string }>(`/api/servers/${serverId}/mc/players`, { body: { action, player, reason: reason || undefined } });
const when = (live: boolean) => (live ? "" : " 서버를 켜면 적용돼요.");

function PlayerList({ serverId, content, canPlayers, changed, kind }: P & { kind: Kind }) {
  const [list, setList] = useState(() => parse(content));
  const [name, setName] = useState(""), [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const cmd = ADD[kind], can = canPlayers && !!cmd;
  const add = async () => {
    const n = name.trim();
    if (!/^[A-Za-z0-9_]{2,16}$/.test(n) || !cmd) return toast.err(new Error("마크 닉네임을 정확히 적어 주세요."));
    setBusy(true);
    try {
      const r = await act(serverId, cmd[0], n, reason.trim());
      setList((v) => [...v.filter((x) => x.name.toLowerCase() !== r.name.toLowerCase()), { name: r.name, level: kind === "ops" ? 4 : undefined, reason: reason.trim() || undefined }]);
      setName(""); setReason(""); changed();
      toast.ok((kind === "banned-players" ? `${r.name} 님을 차단했어요.` : `${r.name} 님을 추가했어요.`) + when(r.live));
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const remove = async (e: Entry) => {
    if (!cmd) return;
    setBusy(true);
    try { const r = await act(serverId, cmd[1], e.name); setList((v) => v.filter((x) => x !== e)); changed(); toast.ok((kind === "banned-players" ? `${e.name} 님의 차단을 풀었어요.` : `${e.name} 님을 뺐어요.`) + when(r.live)); }
    catch (err) { toast.err(err); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {can && (
        <form className="grid gap-2 sm:flex" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="마크 닉네임" maxLength={16} className={cx(field, "sm:flex-1")} />
          {kind === "banned-players" && <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="이유 (안 적어도 돼요)" maxLength={100} className={cx(field, "sm:flex-1")} />}
          <button disabled={busy || name.trim().length < 2} className={cx("rounded-full px-5 py-3 text-sm font-bold disabled:opacity-40", kind === "banned-players" ? "bg-bad text-white" : "bg-white text-[#05060a]")}>{WORD[kind]}</button>
        </form>
      )}
      {list.length === 0 ? <p className={empty}>{EMPTY[kind]}</p> : (
        <div className="grid gap-2 sm:grid-cols-2">
          {list.map((e) => (
            <div key={(e.uuid ?? "") + e.name} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" src={`https://mc-heads.net/avatar/${encodeURIComponent(e.name)}/40`} alt="" className="h-10 w-10 rounded-lg bg-white/5" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{e.name}</div>
                {(kind === "ops" || e.reason) && <div className="truncate text-xs text-muted">{kind === "ops" ? `권한 ${e.level ?? 4}단계` : e.reason}</div>}
              </div>
              {can && <RowButton icon="x" tone="bad" disabled={busy} onClick={() => void remove(e)}>{kind === "banned-players" ? "풀기" : "빼기"}</RowButton>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function IpList({ serverId, content, canPlayers, changed }: P) {
  const [list, setList] = useState<{ ip: string; reason?: string }[]>(() => { try { const v = JSON.parse(content || "[]"); return Array.isArray(v) ? v.filter((x) => x && typeof x.ip === "string") : []; } catch { return []; } });
  const [ip, setIp] = useState(""), [reason, setReason] = useState(""), [busy, setBusy] = useState(false);
  const go = async (action: "banIp" | "pardonIp", v: string, why = "") => {
    setBusy(true);
    try {
      const r = await act(serverId, action, v, why);
      setList((l) => [...l.filter((x) => x.ip !== v), ...(action === "banIp" ? [{ ip: v, reason: why }] : [])]);
      if (action === "banIp") { setIp(""); setReason(""); }
      changed(); toast.ok((action === "banIp" ? `${v} 를 차단했어요.` : `${v} 차단을 풀었어요.`) + when(r.live));
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {canPlayers && (
        <form className="grid gap-2 sm:flex" onSubmit={(e) => { e.preventDefault(); void go("banIp", ip.trim(), reason.trim()); }}>
          <input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="IP 주소 (예: 1.2.3.4)" maxLength={39} inputMode="decimal" className={cx(field, "font-mono sm:flex-1")} />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="이유 (안 적어도 돼요)" maxLength={100} className={cx(field, "sm:flex-1")} />
          <button disabled={busy || !/^(\d{1,3}(\.\d{1,3}){3}|[0-9a-fA-F:]{3,39})$/.test(ip.trim())} className="rounded-full bg-bad px-5 py-3 text-sm font-bold text-white disabled:opacity-40">차단하기</button>
        </form>
      )}
      {list.length === 0 ? <p className={empty}>차단한 IP가 없어요.</p> : (
        <div className="space-y-2">
          {list.map((x) => (
            <div key={x.ip} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-2.5">
              <span className="min-w-0 flex-1"><span className="block break-all font-mono font-bold">{x.ip}</span>{x.reason && <span className="block truncate text-xs text-muted">{x.reason}</span>}</span>
              {canPlayers && <RowButton icon="x" tone="bad" disabled={busy} onClick={() => void go("pardonIp", x.ip)}>풀기</RowButton>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Eula({ content, canWrite, save }: P) {
  const [busy, setBusy] = useState(false);
  const on = /eula\s*=\s*true/i.test(content);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line px-5 py-4">
      <span className={cx("font-bold", on ? "text-ok" : "text-warn")}>{on ? "약관에 동의했어요" : "아직 동의하지 않았어요"}</span>
      {canWrite && !on && <button disabled={busy} onClick={async () => { setBusy(true); await save("eula=true\n", "동의했어요."); setBusy(false); }} className="rounded-full bg-ok px-5 py-2.5 text-sm font-bold text-[#05060a]">동의하기</button>}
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
/** 한글은 파일에 \\uXXXX 로 적힌다: 화면에는 글자로, 저장할 때는 다시 바꾼다 */
const unesc = (v: string) => v.replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
const esc = (v: string) => v.replace(/[^\x00-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
const KNOWN_KEYS = new Set(FIELDS.flatMap((g) => g.items.map((f) => f.key)));

function Properties({ content, canWrite, save }: P) {
  const lines = useMemo(() => content.split(/\r?\n/), [content]);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(lines.filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), unesc(l.slice(l.indexOf("=") + 1))])));
  const [more, setMore] = useState(false);
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => { setVals((x) => ({ ...x, [k]: v })); setDirty(true); };
  const build = () => {
    const seen = new Set<string>();
    const out = lines.map((l) => {
      if (!l || l.startsWith("#") || !l.includes("=")) return l;
      const k = l.slice(0, l.indexOf("="));
      seen.add(k);
      return `${k}=${esc(vals[k] ?? "")}`;
    });
    for (const [k, v] of Object.entries(vals)) if (!seen.has(k)) out.push(`${k}=${esc(v)}`);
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
          <button disabled={!dirty || busy} onClick={async () => { setBusy(true); if (await save(build(), "저장했어요. 서버를 다시 켜면 적용돼요.")) setDirty(false); setBusy(false); }} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">{busy ? "저장 중…" : "저장"}</button>
        </div>
      )}
    </div>
  );
}
