"use client";
import { useEffect, useRef, useState } from "react";
import { useApi, cx, Select, Combo } from "@/components/ui";

/**
 * 마크 명령어 만들기. 명령어를 고르면 필요한 값(대상 · 아이템 · 개수 …)을 하나씩 골라서 실행한다.
 * 값이 없는 명령어는 누르면 바로 실행.
 */
type Opt = [value: string, label: string];
type Arg =
  | { k: "player"; label: string; from?: "online" | "banned" | "whitelist" | "ops"; selectors?: boolean; opt?: boolean }
  | { k: "pick"; label: string; options: Opt[]; def?: string }
  | { k: "num"; label: string; min?: number; max?: number; def: number; unit?: string }
  | { k: "text"; label: string; placeholder?: string; opt?: boolean; max?: number }
  | { k: "item"; label: string };
export type Cmd = { label: string; desc?: string; args?: Arg[]; build: (v: string[]) => string | string[] };

const SELECTORS: Opt[] = [["@a", "모두"], ["@p", "가장 가까운 사람"], ["@r", "무작위 한 명"]];
const ITEMS: Opt[] = [
  ["diamond", "다이아몬드"], ["iron_ingot", "철 주괴"], ["gold_ingot", "금 주괴"], ["emerald", "에메랄드"], ["netherite_ingot", "네더라이트 주괴"],
  ["diamond_sword", "다이아몬드 검"], ["netherite_sword", "네더라이트 검"], ["diamond_pickaxe", "다이아몬드 곡괭이"], ["netherite_pickaxe", "네더라이트 곡괭이"],
  ["diamond_axe", "다이아몬드 도끼"], ["bow", "활"], ["crossbow", "쇠뇌"], ["arrow", "화살"], ["trident", "삼지창"], ["shield", "방패"],
  ["diamond_helmet", "다이아몬드 투구"], ["diamond_chestplate", "다이아몬드 흉갑"], ["diamond_leggings", "다이아몬드 레깅스"], ["diamond_boots", "다이아몬드 부츠"],
  ["elytra", "겉날개"], ["firework_rocket", "폭죽 로켓"], ["totem_of_undying", "불사의 토템"], ["golden_apple", "황금 사과"], ["enchanted_golden_apple", "마법이 부여된 황금 사과"],
  ["cooked_beef", "스테이크"], ["bread", "빵"], ["golden_carrot", "황금 당근"], ["ender_pearl", "엔더 진주"], ["experience_bottle", "경험치 병"],
  ["oak_log", "참나무 원목"], ["oak_planks", "참나무 판자"], ["stone", "돌"], ["cobblestone", "조약돌"], ["glass", "유리"], ["torch", "횃불"],
  ["chest", "상자"], ["shulker_box", "셜커 상자"], ["crafting_table", "제작대"], ["furnace", "화로"], ["red_bed", "침대"], ["tnt", "TNT"],
  ["name_tag", "이름표"], ["saddle", "안장"], ["lead", "끈"], ["bucket", "양동이"], ["water_bucket", "물 양동이"], ["lava_bucket", "용암 양동이"],
];
const EFFECTS: Opt[] = [
  ["speed", "신속"], ["haste", "성급함"], ["strength", "힘"], ["jump_boost", "점프 강화"], ["regeneration", "재생"], ["resistance", "저항"],
  ["fire_resistance", "화염 저항"], ["water_breathing", "수중 호흡"], ["invisibility", "투명화"], ["night_vision", "야간 투시"], ["slow_falling", "느린 낙하"],
  ["glowing", "발광"], ["instant_health", "즉시 회복"], ["saturation", "포화"], ["absorption", "흡수"], ["luck", "행운"],
  ["slowness", "구속"], ["weakness", "나약함"], ["blindness", "실명"], ["levitation", "공중 부양"],
];
const MODES: Opt[] = [["survival", "서바이벌"], ["creative", "크리에이티브"], ["adventure", "모험"], ["spectator", "관전"]];
const ENTITIES: Opt[] = [["item", "떨어진 아이템"], ["arrow", "화살"], ["experience_orb", "경험치 구슬"], ["zombie", "좀비"], ["skeleton", "스켈레톤"], ["creeper", "크리퍼"], ["spider", "거미"], ["enderman", "엔더맨"]];

const MOBS: Opt[] = [["zombie", "좀비"], ["skeleton", "스켈레톤"], ["creeper", "크리퍼"], ["spider", "거미"], ["enderman", "엔더맨"], ["villager", "주민"], ["cow", "소"], ["pig", "돼지"], ["sheep", "양"], ["chicken", "닭"], ["wolf", "늑대"], ["cat", "고양이"], ["horse", "말"], ["iron_golem", "철 골렘"], ["ender_dragon", "엔더 드래곤"], ["wither", "위더"], ["warden", "워든"]];
const ENCHANTS: Opt[] = [["sharpness", "날카로움"], ["protection", "보호"], ["efficiency", "효율"], ["unbreaking", "내구성"], ["fortune", "행운"], ["silk_touch", "섬세한 손길"], ["mending", "수선"], ["looting", "약탈"], ["power", "힘"], ["infinity", "무한"], ["feather_falling", "가벼운 착지"], ["fire_aspect", "발화"]];
const who: Arg = { k: "player", label: "누구", selectors: true };
const reason: Arg = { k: "text", label: "사유", placeholder: "비워도 돼요", opt: true, max: 100 };

export const MC_COMMANDS: { group: string; items: Cmd[] }[] = [
  { group: "시간 · 날씨", items: [
    { label: "시간 바꾸기", args: [{ k: "pick", label: "시간", options: [["day", "아침"], ["noon", "정오"], ["night", "밤"], ["midnight", "자정"]] }], build: ([t]) => `time set ${t}` },
    { label: "날씨", args: [{ k: "pick", label: "날씨", options: [["clear", "맑음"], ["rain", "비"], ["thunder", "천둥"]] }], build: ([w]) => `weather ${w}` },
    { label: "낮밤 흐름", args: [{ k: "pick", label: "시간이", options: [["true", "흐르게"], ["false", "멈추게"]] }], build: ([v]) => [`gamerule doDaylightCycle ${v}`, `gamerule advance_time ${v}`] /* 1.21.11 부터 이름이 바뀜 */ },
    { label: "날씨 변화", args: [{ k: "pick", label: "날씨가", options: [["true", "바뀌게"], ["false", "고정"]] }], build: ([v]) => [`gamerule doWeatherCycle ${v}`, `gamerule advance_weather ${v}`] },
  ] },
  { group: "서버", items: [
    { label: "지금 저장", build: () => "save-all" },
    { label: "접속자", build: () => "list" },
    { label: "TPS", build: () => "tps" },
    { label: "렉 진단", desc: "spark", args: [{ k: "pick", label: "무엇을", options: [["health", "서버 상태"], ["tps", "TPS · MSPT"], ["gc", "메모리 정리 기록"]] }], build: ([x]) => `spark ${x}` },
    { label: "플러그인 목록", build: () => "plugins" },
    { label: "버전", build: () => "version" },
    { label: "공지", args: [{ k: "text", label: "내용", placeholder: "모두에게 보낼 말", max: 250 }], build: ([m]) => `say ${m}` },
    { label: "화면에 글자 띄우기", args: [who, { k: "pick", label: "위치", options: [["title", "큰 제목"], ["subtitle", "작은 제목"], ["actionbar", "아래 줄"]] }, { k: "text", label: "내용", max: 120 }],
      build: ([p, w, m]) => w === "subtitle" ? [`title ${p} subtitle ${JSON.stringify({ text: m })}`, `title ${p} title ""`] : `title ${p} ${w} ${JSON.stringify({ text: m })}` },
    { label: "귓속말", args: [{ k: "player", label: "누구에게", selectors: true }, { k: "text", label: "내용", max: 250 }], build: ([p, m]) => `tell ${p} ${m}` },
    { label: "자동 저장", args: [{ k: "pick", label: "자동 저장", options: [["on", "켜기"], ["off", "끄기"]] }], build: ([v]) => `save-${v}` },
  ] },
  { group: "플레이어", items: [
    { label: "OP", args: [{ k: "pick", label: "OP", options: [["op", "주기"], ["deop", "빼기"]] }, { k: "player", label: "누구" }], build: ([a, p]) => `${a} ${p}` },
    { label: "추방", args: [{ k: "player", label: "누구" }, reason], build: ([p, r]) => `kick ${p}${r ? ` ${r}` : ""}` },
    { label: "밴", args: [{ k: "player", label: "누구" }, reason], build: ([p, r]) => `ban ${p}${r ? ` ${r}` : ""}` },
    { label: "밴 해제", args: [{ k: "player", label: "누구", from: "banned" }], build: ([p]) => `pardon ${p}` },
    { label: "게임 모드", args: [who, { k: "pick", label: "모드", options: MODES }], build: ([p, m]) => `gamemode ${m} ${p}` },
    { label: "플레이어에게 이동", args: [{ k: "player", label: "누구를", selectors: true }, { k: "player", label: "누구에게" }], build: ([a, b]) => `tp ${a} ${b}` },
    { label: "좌표로 이동", args: [{ k: "player", label: "누구를", selectors: true }, { k: "text", label: "좌표", placeholder: "x y z  예) 0 80 0" }], build: ([p, c]) => `tp ${p} ${c}` },
    { label: "아이템 주기", args: [who, { k: "item", label: "아이템" }, { k: "num", label: "개수", min: 1, max: 6400, def: 1 }], build: ([p, i, n]) => `give ${p} ${i.includes(":") ? i : `minecraft:${i}`} ${n}` },
    { label: "경험치 주기", args: [who, { k: "num", label: "양", min: 1, max: 100000, def: 10 }, { k: "pick", label: "단위", options: [["levels", "레벨"], ["points", "포인트"]] }], build: ([p, n, u]) => `xp add ${p} ${n} ${u}` },
    { label: "효과 주기", args: [who, { k: "pick", label: "효과", options: EFFECTS }, { k: "num", label: "시간", min: 1, max: 100000, def: 30, unit: "초" }, { k: "num", label: "세기", min: 1, max: 10, def: 1 }],
      build: ([p, e, s, a]) => `effect give ${p} minecraft:${e} ${s} ${Number(a) - 1}` },
    { label: "효과 지우기", args: [who], build: ([p]) => `effect clear ${p}` },
    { label: "체력 · 배고픔 채우기", args: [who], build: ([p]) => [`effect give ${p} minecraft:instant_health 1 10`, `effect give ${p} minecraft:saturation 1 10`] },
    { label: "인벤토리 비우기", args: [who], build: ([p]) => `clear ${p}` },
    { label: "죽이기", args: [who], build: ([p]) => `kill ${p}` },
    { label: "개인 스폰 지정", args: [who, { k: "text", label: "좌표", placeholder: "x y z  비우면 지금 자리", opt: true }], build: ([p, c]) => `spawnpoint ${p}${c ? ` ${c}` : ""}` },
    { label: "인챈트", args: [who, { k: "pick", label: "마법", options: ENCHANTS }, { k: "num", label: "레벨", min: 1, max: 5, def: 1 }], build: ([p, e, n]) => `enchant ${p} minecraft:${e} ${n}` },
    { label: "경험치 빼기", args: [who, { k: "num", label: "레벨", min: 1, max: 100000, def: 1 }], build: ([p, n]) => `xp add ${p} -${n} levels` },
    { label: "IP 밴", args: [{ k: "player", label: "누구" }, reason], build: ([p, r]) => `ban-ip ${p}${r ? ` ${r}` : ""}` },
    { label: "밴 목록", build: () => "banlist" },
    { label: "화이트리스트", args: [{ k: "pick", label: "할 일", options: [["add", "추가"], ["remove", "빼기"]] }, { k: "player", label: "누구", from: "whitelist" }], build: ([a, p]) => `whitelist ${a} ${p}` },
  ] },
  { group: "월드", items: [
    { label: "난이도", args: [{ k: "pick", label: "난이도", options: [["peaceful", "평화로움"], ["easy", "쉬움"], ["normal", "보통"], ["hard", "어려움"]] }], build: ([d]) => `difficulty ${d}` },
    { label: "스폰 위치", args: [{ k: "text", label: "좌표", placeholder: "x y z  예) 0 80 0" }], build: ([c]) => `setworldspawn ${c}` },
    { label: "월드 경계", args: [{ k: "num", label: "크기", min: 16, max: 59999968, def: 5000, unit: "블록" }], build: ([n]) => `worldborder set ${n}` },
    { label: "청소", args: [{ k: "pick", label: "무엇을", options: ENTITIES }], build: ([e]) => `kill @e[type=minecraft:${e}]` },
    { label: "시드 보기", build: () => "seed" },
    { label: "몹 소환", args: [{ k: "pick", label: "무엇을", options: MOBS }, { k: "player", label: "누구 옆에", selectors: true }], build: ([m, p]) => `execute at ${p} run summon minecraft:${m} ~ ~ ~` },
    { label: "월드 경계 중심", args: [{ k: "text", label: "좌표", placeholder: "x z  예) 0 0" }], build: ([c]) => `worldborder center ${c}` },
    { label: "월드 경계 풀기", build: () => "worldborder set 59999968" },
    { label: "번개 내리기", args: [{ k: "player", label: "누구 위에", selectors: true }], build: ([p]) => `execute at ${p} run summon minecraft:lightning_bolt ~ ~ ~` },
  ] },
  { group: "화이트리스트", items: [
    { label: "화이트리스트 사용", args: [{ k: "pick", label: "화이트리스트", options: [["on", "켜기"], ["off", "끄기"]] }], build: ([v]) => `whitelist ${v}` },
    { label: "화이트리스트 목록", build: () => "whitelist list" },
    { label: "다시 읽기", build: () => "whitelist reload" },
  ] },
];

type Players = { online: { players: string[] }; whitelist: { name: string }[]; banned: { name: string }[]; ops: { name: string }[] };

/** 위로 열리는 명령어 목록. 값이 없는 건 바로 실행, 있는 건 입력줄로 넘긴다 */
export function McCommandMenu({ onRun, onPick }: { onRun: (commands: string[]) => void; onPick: (c: Cmd) => void }) {
  const [q, setQ] = useState("");
  const groups = MC_COMMANDS.map((g) => ({ ...g, items: g.items.filter((c) => !q.trim() || `${g.group} ${c.label} ${c.desc ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) })).filter((g) => g.items.length);
  return (
    <div>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="명령어 찾기" className="mb-3 w-full rounded-xl border border-line bg-white/[0.04] px-3 py-2 text-sm outline-none focus:border-accent" />
      {groups.map((g) => (
        <div key={g.group} className="mb-3 last:mb-0">
          <div className="mb-1.5 px-1 text-[11px] font-semibold text-muted">{g.group}</div>
          <div className="flex flex-wrap gap-1.5">
            {g.items.map((c) => (
              <button key={c.label} onClick={() => (c.args?.length ? onPick(c) : onRun([c.build([])].flat()))} title={c.args?.length ? "값 골라서 실행" : "바로 실행"}
                className="rounded-full border border-line bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-white/80 transition hover:border-accent/60 hover:text-white">
                {c.label}{c.args?.length ? <span className="ml-1 text-muted">›</span> : null}
              </button>
            ))}
          </div>
        </div>
      ))}
      {!groups.length && <p className="py-4 text-center text-sm text-muted">찾는 명령어가 없어요.</p>}
    </div>
  );
}

const ctl = "h-9 rounded-lg border border-line bg-white/[0.04] px-2.5 text-sm outline-none focus:border-accent";

/** 입력줄 안에서 값 고르기: [효과 지우기 ×] [누구 ▾] … ↑ */
export function InlineCommand({ serverId, cmd, onRun, onCancel }: { serverId: string; cmd: Cmd; onRun: (commands: string[]) => void; onCancel: () => void }) {
  const players = useApi<Players>(`/api/servers/${serverId}/mc/players`);
  const args = cmd.args ?? [];
  const [vals, setVals] = useState<string[]>(() => args.map((a) => a.k === "pick" ? a.def ?? a.options[0]![0] : a.k === "num" ? String(a.def) : ""));
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => { first.current?.querySelector<HTMLElement>("input,select")?.focus(); }, []);
  const set = (i: number, v: string) => setVals((x) => x.map((y, j) => (j === i ? v : y)));

  const ok = args.every((a, i) => {
    const v = (vals[i] ?? "").trim();
    if (a.k === "num") return v !== "" && Number(v) >= (a.min ?? -Infinity) && Number(v) <= (a.max ?? Infinity);
    if (a.k === "player") return !!a.opt || /^(@[aprs]|[A-Za-z0-9_.]{1,16})$/.test(v);
    return ("opt" in a && !!a.opt) || v !== "";
  });
  const out = ok ? [cmd.build(vals.map((v) => v.trim()))].flat() : [];
  const p = players.data;
  const names = (a: Extract<Arg, { k: "player" }>) => {
    if (!p) return [];
    const list = a.from === "banned" ? p.banned.map((x) => x.name) : a.from === "whitelist" ? [...p.online.players, ...p.whitelist.map((x) => x.name)] : a.from === "ops" ? p.ops.map((x) => x.name) : p.online.players;
    return [...new Set(list)];
  };

  return (
    <form className="flex min-w-0 flex-1 flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (ok) onRun(out); }}
      onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }}>
      <span className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent/20 pl-3 pr-1.5 text-sm font-bold text-white">
        {cmd.label}
        <button type="button" onClick={onCancel} aria-label="취소" className="grid h-6 w-6 place-items-center rounded-md text-white/60 hover:bg-white/10 hover:text-white">×</button>
      </span>
      <div ref={first} className="contents">
        {args.map((a, i) => {
          const v = vals[i] ?? "";
          if (a.k === "pick") return (
            <span key={i} className="inline-block min-w-[140px]">
              <Select value={v} onChange={(e) => set(i, e.target.value)} aria-label={a.label}>
                {a.options.map(([val, l]) => <option key={val} value={val}>{l}</option>)}
              </Select>
            </span>
          );
          if (a.k === "num") return (
            <label key={i} className="inline-flex items-center gap-1.5 text-xs text-muted">{a.label}
              <input type="number" value={v} min={a.min} max={a.max} onChange={(e) => set(i, e.target.value)} className={cx(ctl, "w-20 text-white")} />{a.unit}
            </label>
          );
          if (a.k === "text") return <input key={i} value={v} maxLength={a.max ?? 200} onChange={(e) => set(i, e.target.value)} placeholder={a.placeholder ? `${a.label} · ${a.placeholder}` : a.label} className={cx(ctl, "min-w-[160px] flex-1")} />;
          if (a.k === "item") return (
            <span key={i}>
              <Combo value={v} onChange={(x) => set(i, x.replace(/\s/g, ""))} options={ITEMS} placeholder="아이템" className={cx(ctl, "w-44 font-mono")} />
            </span>
          );
          const ns = names(a);
          return (
            <span key={i}>
              <Combo value={v} onChange={(x) => set(i, x.trim())} maxLength={16} placeholder={a.label} className={cx(ctl, "w-36")}
                options={[...ns.map((n) => [n, "접속 중"] as [string, string]), ...(a.selectors ? SELECTORS.map(([s, l]) => [s, l] as [string, string]) : [])]} />
            </span>
          );
        })}
      </div>
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={out.join("\n")}>{out.length ? out.map((c) => `/${c}`).join("  ·  ") : ""}</span>
      <button disabled={!ok} aria-label="실행" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-lg font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-30">↑</button>
    </form>
  );
}
