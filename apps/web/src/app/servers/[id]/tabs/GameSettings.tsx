"use client";
// 게임 설정: server.properties 를 분류별 쉬운 화면으로 + 게임 규칙 · 아이콘 · 지도 · 초대 링크
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Loading, cx, toast } from "@/components/ui";
import { GameRules, MotdIcon, LiveMap, JoinLink } from "./World";
import type { TabProps } from "../types";

type Field = { key: string; label: string; hint?: string } & ({ type: "bool" } | { type: "num"; min?: number; max?: number; unit?: string } | { type: "text"; placeholder?: string } | { type: "pick"; options: [string, string][] });
type Group = { id: string; label: string; desc: string; icon: string; fields?: Field[] };

const GROUPS: Group[] = [
  { id: "basic", label: "기본", desc: "서버 소개와 게임 방식을 정해요.", icon: "M4 6h16M4 12h10M4 18h7", fields: [
    { key: "motd", label: "서버 소개 문구", hint: "멀티플레이 목록에 보이는 글이에요.", type: "text", placeholder: "우리 서버에 놀러 오세요" },
    { key: "gamemode", label: "게임 모드", hint: "처음 들어온 사람이 시작하는 방식이에요.", type: "pick", options: [["survival", "서바이벌"], ["creative", "크리에이티브"], ["adventure", "모험"], ["spectator", "관전"]] },
    { key: "force-gamemode", label: "게임 모드 고정", hint: "들어올 때마다 위 모드로 바꿔요.", type: "bool" },
    { key: "difficulty", label: "난이도", hint: "평화로움에서는 몬스터가 나오지 않아요.", type: "pick", options: [["peaceful", "평화로움"], ["easy", "쉬움"], ["normal", "보통"], ["hard", "어려움"]] },
    { key: "hardcore", label: "하드코어", hint: "한 번 죽으면 관전만 할 수 있어요.", type: "bool" },
    { key: "max-players", label: "최대 인원", hint: "동시에 들어올 수 있는 사람 수예요.", type: "num", min: 1, max: 1000, unit: "명" },
  ] },
  { id: "join", label: "접속", desc: "누가 들어올 수 있는지 정해요.", icon: "M15 3h4v18h-4M10 17l5-5-5-5M15 12H3", fields: [
    { key: "white-list", label: "화이트리스트만 들어오기", hint: "플레이어 탭에서 넣은 사람만 들어와요.", type: "bool" },
    { key: "enforce-whitelist", label: "화이트리스트 바로 적용", hint: "목록에서 빼면 접속 중이어도 나가요.", type: "bool" },
    { key: "online-mode", label: "정품만 들어오기", hint: "끄면 정품이 아닌 계정도 들어와요.", type: "bool" },
    { key: "enforce-secure-profile", label: "채팅 서명 확인", hint: "끄면 오래된 런처도 채팅할 수 있어요.", type: "bool" },
    { key: "player-idle-timeout", label: "가만히 있으면 내보내기", hint: "0 이면 내보내지 않아요.", type: "num", min: 0, max: 1440, unit: "분" },
  ] },
  { id: "player", label: "플레이어", desc: "플레이어끼리 할 수 있는 것을 정해요.", icon: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0", fields: [
    { key: "pvp", label: "서로 공격하기 (PvP)", type: "bool" },
    { key: "allow-flight", label: "비행 허용", hint: "날개 · 비행 플러그인을 쓰면 켜 주세요.", type: "bool" },
    { key: "spawn-protection", label: "스폰 보호 범위", hint: "관리자가 아니면 스폰 근처를 부수지 못해요.", type: "num", min: 0, max: 1000, unit: "칸" },
    { key: "op-permission-level", label: "관리자 권한 단계", hint: "4 는 모든 명령어를 쓸 수 있어요.", type: "pick", options: [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]] },
  ] },
  { id: "world", label: "월드", desc: "월드가 어떻게 만들어질지 정해요.", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18", fields: [
    { key: "level-name", label: "월드 폴더 이름", hint: "바꾸면 새 월드로 시작해요.", type: "text" },
    { key: "level-seed", label: "월드 시드", hint: "새 월드를 만들 때만 적용돼요.", type: "text", placeholder: "비워 두면 무작위" },
    { key: "level-type", label: "월드 종류", type: "pick", options: [["minecraft:normal", "보통"], ["minecraft:flat", "평지"], ["minecraft:large_biomes", "큰 생물 군계"], ["minecraft:amplified", "증폭"]] },
    { key: "generate-structures", label: "마을 · 구조물 만들기", type: "bool" },
    { key: "allow-nether", label: "네더 가기", type: "bool" },
    { key: "max-world-size", label: "월드 최대 크기", hint: "반지름이에요.", type: "num", min: 1, max: 29999984, unit: "칸" },
  ] },
  { id: "mobs", label: "몹", desc: "동물과 몬스터가 나올지 정해요.", icon: "M6 8l2-4h8l2 4v8a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4zM9.5 12h.01M14.5 12h.01", fields: [
    { key: "spawn-monsters", label: "몬스터 나오기", type: "bool" },
    { key: "spawn-animals", label: "동물 나오기", type: "bool" },
    { key: "spawn-npcs", label: "주민 나오기", type: "bool" },
  ] },
  { id: "pack", label: "리소스 팩", desc: "들어올 때 받을 리소스 팩을 정해요.", icon: "M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10", fields: [
    { key: "resource-pack", label: "리소스 팩 주소", hint: "zip 파일을 바로 받을 수 있는 https 주소예요.", type: "text", placeholder: "https://…/pack.zip" },
    { key: "require-resource-pack", label: "꼭 받아야 들어오기", type: "bool" },
    { key: "resource-pack-prompt", label: "받을 때 보일 말", type: "text" },
  ] },
  { id: "perf", label: "성능", desc: "렉이 걸리면 여기 숫자를 낮춰 보세요.", icon: "M13 2 4 14h7l-1 8 9-12h-7z", fields: [
    { key: "view-distance", label: "시야 거리", hint: "낮을수록 가벼워요. 기본 10.", type: "num", min: 2, max: 32, unit: "청크" },
    { key: "simulation-distance", label: "움직이는 거리", hint: "몹과 농장이 움직이는 범위예요. 기본 10.", type: "num", min: 2, max: 32, unit: "청크" },
    { key: "max-tick-time", label: "멈춤 감지 시간", hint: "-1 이면 끄기. 큰 모드팩은 -1 을 추천해요.", type: "num", min: -1, max: 600000, unit: "ms" },
    { key: "sync-chunk-writes", label: "안전하게 저장", hint: "끄면 빨라지지만 갑자기 꺼지면 손상될 수 있어요.", type: "bool" },
    { key: "entity-broadcast-range-percentage", label: "몹 보이는 거리", type: "num", min: 10, max: 1000, unit: "%" },
  ] },
  { id: "adv", label: "고급", desc: "잘 모르면 그대로 두세요.", icon: "M8 6l1.5 2h5L16 6M7 10h10v5a5 5 0 0 1-10 0zM4 13h3M17 13h3M5 18l2-1M19 18l-2-1", fields: [
    { key: "enable-command-block", label: "명령 블록", type: "bool" },
    { key: "enable-query", label: "서버 정보 조회 허용", type: "bool" },
    { key: "broadcast-console-to-ops", label: "콘솔 명령을 관리자에게 보여 주기", type: "bool" },
  ] },
];
const SPECIAL = [
  { id: "rules", label: "게임 규칙", icon: "M5 4h14v16H5zM9 8h6M9 12h6M9 16h4" },
  { id: "motd", label: "아이콘 · 소개", icon: "M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4" },
  { id: "map", label: "실시간 지도", icon: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14" },
  { id: "join", label: "초대 링크", icon: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" },
  { id: "etc", label: "그 밖의 설정", icon: "M5 12h.01M12 12h.01M19 12h.01" },
];
const KNOWN = new Set(GROUPS.flatMap((g) => g.fields?.map((f) => f.key) ?? []));
const Ico = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0" aria-hidden><path d={d} /></svg>;
const plainMotd = (m: string) => m.replace(/\\u00a7./g, "").replace(/§./g, "").replace(/\\n/g, " ");

export function GameSettings({ s, sub, onSub }: TabProps & { sub?: string; onSub: (v: string) => void }) {
  const [orig, setOrig] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const cur = sub ?? "basic";
  const canWrite = s.permissions["files.write"];
  const ptero = s.backend === "PTERODACTYL";

  const load = async () => {
    try {
      const r = await api<{ content: string }>(`/api/servers/${s.id}/files/content?file=${encodeURIComponent("/server.properties")}`);
      setOrig(r.content);
      setVals(Object.fromEntries(r.content.split(/\r?\n/).filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])));
      setDirty(new Set());
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  useEffect(() => { void load(); }, [s.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: string, v: string) => { setVals((x) => ({ ...x, [k]: v })); setDirty((d) => new Set(d).add(k)); };
  const build = () => {
    const lines = (orig ?? "").split(/\r?\n/), seen = new Set<string>();
    const out = lines.map((l) => { if (!l || l.startsWith("#") || !l.includes("=")) return l; const k = l.slice(0, l.indexOf("=")); seen.add(k); return `${k}=${vals[k] ?? ""}`; });
    for (const [k, v] of Object.entries(vals)) if (!seen.has(k)) out.splice(out.length && out[out.length - 1] === "" ? out.length - 1 : out.length, 0, `${k}=${v}`);
    return out.join("\n");
  };
  const save = async (restart: boolean) => {
    setBusy(true);
    try {
      await api(`/api/servers/${s.id}/files/content`, { method: "PUT", body: { file: "/server.properties", content: build() } });
      if (restart) await api(`/api/servers/${s.id}/power`, { body: { action: "restart" } });
      toast.ok(restart ? "저장하고 다시 켜는 중이에요." : "저장했어요. 서버를 다시 켜면 적용돼요.");
      await load();
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };

  const found = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return null;
    return GROUPS.flatMap((g) => (g.fields ?? []).filter((f) => `${f.label} ${f.hint ?? ""} ${f.key}`.toLowerCase().includes(t)));
  }, [q]);

  const special = SPECIAL.filter((x) => x.id !== "map" || (s.permissions.plugins && ptero)).filter((x) => x.id !== "join" || s.permissions.players);
  const group = GROUPS.find((g) => g.id === cur);
  const other = Object.keys(vals).filter((k) => !KNOWN.has(k)).sort();
  const GM: Record<string, string> = { survival: "서바이벌", creative: "크리에이티브", adventure: "모험", spectator: "관전" };
  const DF: Record<string, string> = { peaceful: "평화로움", easy: "쉬움", normal: "보통", hard: "어려움" };

  return (
    <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
      {/* 왼쪽: 미리보기 · 찾기 · 분류 */}
      <aside className="space-y-3 lg:sticky lg:top-32 lg:self-start">
        <div className="relative hidden overflow-hidden rounded-2xl border border-line lg:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/thumb/minecraft.webp" alt="" className="h-28 w-full object-cover" />
          <div className="absolute bottom-2 left-2 flex gap-1">
            {vals.gamemode && <span className="rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold backdrop-blur">{GM[vals.gamemode] ?? vals.gamemode}</span>}
            {vals.difficulty && <span className="rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold backdrop-blur">{DF[vals.difficulty] ?? vals.difficulty}</span>}
          </div>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="설정 찾기" className="w-full rounded-xl border border-line bg-black/20 px-3.5 py-2.5 text-sm outline-none focus:border-accent" />
        <nav className="flex gap-1 overflow-x-auto lg:flex-col">
          {[...GROUPS, ...special].map((g) => (
            <button key={g.id} onClick={() => { setQ(""); onSub(g.id); }}
              className={cx("flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm transition", cur === g.id && !q ? "bg-white/[0.08] font-semibold text-white" : "text-muted hover:text-white")}>
              <Ico d={g.icon} />{g.label}
              {(GROUPS.find((x) => x.id === g.id)?.fields ?? []).some((f) => dirty.has(f.key)) && <i className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" />}
            </button>
          ))}
        </nav>
      </aside>

      {/* 오른쪽 */}
      <div className="min-w-0">
        {cur === "rules" && !q ? <GameRules s={s} reload={async () => undefined} />
          : cur === "motd" && !q ? <MotdIcon s={s} reload={async () => undefined} />
          : cur === "map" && !q ? <LiveMap s={s} reload={async () => undefined} />
          : cur === "join" && !q ? <JoinLink s={s} reload={async () => undefined} />
          : orig === null ? <Loading error={err} />
          : (
            <div className="space-y-5">
              <div>
                <h2 className="text-xl font-extrabold">{found ? `"${q}" 찾은 설정 ${found.length}개` : group?.label ?? "그 밖의 설정"}</h2>
                <p className="mt-1 text-sm text-muted">{found ? "" : group?.desc ?? "자주 쓰지 않는 설정이에요. 잘 모르면 그대로 두세요."}</p>
              </div>
              {!found && cur === "basic" && (
                <div className="rounded-2xl border border-line bg-black/30 p-4">
                  <div className="text-xs text-muted">멀티플레이 목록에서 이렇게 보여요</div>
                  <div className="mt-3 flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/img/thumb/minecraft.webp" alt="" className="h-12 w-12 rounded object-cover" />
                    <div className="min-w-0 flex-1 font-mono text-sm"><div className="truncate font-bold">{s.name}</div><div className="truncate text-white/60">{plainMotd(vals.motd ?? "") || "A Minecraft Server"}</div></div>
                    <span className="font-mono text-xs text-white/60">0/{vals["max-players"] ?? 20}</span>
                  </div>
                </div>
              )}
              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
                {(found ?? group?.fields ?? other.map((k) => ({ key: k, label: k, type: "text" as const }))).map((f) => (
                  <Row key={f.key} f={f} v={vals[f.key] ?? ""} changed={dirty.has(f.key)} disabled={!canWrite} onChange={(v) => set(f.key, v)} />
                ))}
                {(found?.length === 0) && <div className="p-6 text-center text-sm text-muted">맞는 설정이 없어요.</div>}
              </div>
            </div>
          )}

        {dirty.size > 0 && canWrite && (
          <div className="sticky bottom-3 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/40 bg-[#14121f]/95 px-5 py-3 shadow-2xl backdrop-blur">
            <span className="text-sm"><b>{dirty.size}개</b> 바꿨어요. 서버를 다시 켜야 적용돼요.</span>
            <span className="flex gap-2">
              <button disabled={busy} onClick={() => { void load(); }} className="rounded-full px-4 py-2 text-sm text-muted hover:text-white">되돌리기</button>
              <button disabled={busy} onClick={() => void save(false)} className="rounded-full border border-white/25 px-4 py-2 text-sm font-bold hover:border-white/50">저장만</button>
              {s.permissions.power && <button disabled={busy} onClick={() => void save(true)} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a]">저장하고 다시 켜기</button>}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function Row({ f, v, changed, disabled, onChange }: { f: Field; v: string; changed: boolean; disabled: boolean; onChange: (v: string) => void }) {
  const input = "w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-sm outline-none focus:border-accent disabled:opacity-60";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{f.label}</span>{changed && <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-semibold text-accent">다시 켜면 적용돼요</span>}</div>
        {f.hint && <div className="mt-0.5 text-xs text-muted">{f.hint}</div>}
      </div>
      <div className={f.type === "pick" ? "w-full sm:w-auto" : f.type === "bool" ? "" : "w-full sm:w-64"}>
        {f.type === "bool" ? (
          <button type="button" role="switch" aria-checked={v === "true"} aria-label={f.label} disabled={disabled} onClick={() => onChange(v === "true" ? "false" : "true")}
            className={cx("relative block h-7 w-12 rounded-full transition", v === "true" ? "bg-accent" : "bg-white/15")}>
            <span className={cx("absolute top-1 h-5 w-5 rounded-full bg-white transition-all", v === "true" ? "left-6" : "left-1")} />
          </button>
        ) : f.type === "pick" ? (
          <div className="flex flex-wrap gap-1 sm:justify-end">
            {f.options.map(([val, lab]) => <button key={val} type="button" disabled={disabled} onClick={() => onChange(val)} className={cx("rounded-full px-3.5 py-1.5 text-xs font-semibold transition", v === val ? "bg-white text-[#05060a]" : "border border-white/15 text-white/70 hover:border-white/40")}>{lab}</button>)}
          </div>
        ) : f.type === "num" ? (
          <div className="flex items-center gap-2"><input className={input} disabled={disabled} type="number" min={f.min} max={f.max} value={v} onChange={(e) => onChange(e.target.value)} />{f.unit && <span className="shrink-0 text-sm text-muted">{f.unit}</span>}</div>
        ) : (
          <input className={input} disabled={disabled} placeholder={f.placeholder} value={v} onChange={(e) => onChange(e.target.value)} />
        )}
      </div>
    </div>
  );
}
