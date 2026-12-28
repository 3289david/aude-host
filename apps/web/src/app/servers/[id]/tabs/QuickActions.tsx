"use client";
// 쉽게 보기의 큰 그림 버튼: 메뉴나 명령어를 몰라도 하고 싶은 일을 눌러서 한다. 창마다 질문은 하나
import { useState } from "react";
import { api } from "@/lib/api";
import { Modal, cx, toast } from "@/components/ui";
import type { ServerInfo } from "../types";

const goto = (main: string, sub?: string) => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main, sub } }));
const askAi = (prompt: string) => window.dispatchEvent(new CustomEvent("aude:askai", { detail: prompt }));
/** "서바이벌로" · "맑음으로": 받침이 있으면(ㄹ 빼고) 으로 */
const ro = (w: string) => { const c = (w.charCodeAt(w.length - 1) - 44032) % 28; return c === 0 || c === 8 ? "로" : "으로"; };
type Act = { id: string; name: string; art: string; show?: boolean; /** 켜져 있어야 할 수 있는 일 */ live?: boolean; run: () => void };

/** 난이도 · 시간처럼 누르면 바로 바뀌는 것 */
const GAME: { title: string; opts: [label: string, cmds: string[]][] }[] = [
  { title: "난이도", opts: [["몬스터 없음", ["difficulty peaceful"]], ["쉬움", ["difficulty easy"]], ["보통", ["difficulty normal"]], ["어려움", ["difficulty hard"]]] },
  { title: "모두의 게임 모드", opts: [["서바이벌", ["defaultgamemode survival", "gamemode survival @a"]], ["크리에이티브", ["defaultgamemode creative", "gamemode creative @a"]]] },
  { title: "시간", opts: [["아침", ["time set day"]], ["밤", ["time set night"]]] },
  { title: "날씨", opts: [["맑음", ["weather clear"]], ["비", ["weather rain"]]] },
];
const TROUBLE: Record<string, [string, string][]> = {
  MINECRAFT: [
    ["친구가 못 들어와요", "친구가 서버에 못 들어와. 서버가 켜져 있는지, 화이트리스트 · 정품 인증 · 버전 · 주소에 문제가 없는지 확인하고 고쳐 줘."],
    ["렉이 걸려요", "서버에 렉이 걸려. 원인을 찾아서 가볍게 설정을 맞춰 줘."],
    ["서버가 안 켜져요", "서버가 안 켜져. 로그를 보고 원인을 찾아서 고친 다음 다시 켜 줘."],
    ["플러그인이 안 돼요", "플러그인이 작동하지 않아. 어떤 플러그인이 왜 안 되는지 로그를 보고 고쳐 줘."],
  ],
  DISCORD_BOT: [["봇이 오프라인이에요", "디스코드 봇이 오프라인이야. 로그와 토큰을 확인하고 고쳐 줘."], ["봇이 대답을 안 해요", "봇은 켜져 있는데 명령에 대답하지 않아. 인텐트 · 권한 · 코드를 확인해서 고쳐 줘."], ["자꾸 꺼져요", "봇이 자꾸 꺼져. 로그를 보고 원인을 찾아서 고쳐 줘."]],
};
const COMMON: [string, string][] = [["안 켜져요", "서버가 안 켜져. 로그를 보고 원인을 찾아서 고쳐 줘."], ["접속이 안 돼요", "서버에 접속이 안 돼. 포트와 로그를 확인해서 고쳐 줘."], ["자꾸 꺼져요", "서버가 자꾸 꺼져. 로그를 보고 원인을 찾아서 고쳐 줘."]];

export function QuickActions({ s, on, people, onInvite }: { s: ServerInfo; on: boolean; people: string[]; onInvite: (() => void) | null }) {
  const [open, setOpen] = useState<"admin" | "game" | "help" | null>(null);
  const [name, setName] = useState("");
  const [help, setHelp] = useState("");
  const [busy, setBusy] = useState("");
  const p = s.permissions, mc = s.category === "MINECRAFT";
  const send = async (key: string, cmds: string[], done: string) => {
    setBusy(key);
    try { for (const command of cmds) await api(`/api/servers/${s.id}/command`, { body: { command } }); toast.ok(done); return true; }
    catch (e) { toast.err(e); return false; } finally { setBusy(""); }
  };
  const backup = async () => {
    setBusy("backup");
    try { await api(`/api/servers/${s.id}/backups`, { body: {} }); toast.ok("지금 모습을 저장하고 있어요. 백업 메뉴에서 되돌릴 수 있어요."); }
    catch (e) { toast.err(e); } finally { setBusy(""); }
  };
  const tell = (text: string) => { setOpen(null); setHelp(""); if (p.ai) askAi(text); else window.location.assign("/support"); };
  const admin = async (n: string) => { if (await send(`op-${n}`, [`op ${n}`], `${n} 님을 관리자로 만들었어요.`)) { setOpen(null); setName(""); } };

  const acts: Act[] = ([
    { id: "invite", name: "친구 초대", art: "ipv6/anywhere", show: mc && !!onInvite, run: () => onInvite?.() },
    { id: "plugins", name: "기능 넣기", art: "variant/modpack", show: mc && p.plugins, run: () => goto("plugins") },
    { id: "game", name: "게임 바꾸기", art: "games", show: mc && p["console.write"], live: true, run: () => setOpen("game") },
    { id: "admin", name: "관리자 정하기", art: "order/name", show: mc && p["console.write"], live: true, run: () => setOpen("admin") },
    { id: "token", name: "봇 연결", art: "discord-bot", show: s.category === "DISCORD_BOT" && p.settings, run: () => goto("bot") },
    { id: "files", name: "파일 올리기", art: "c-attach", show: !mc && p["files.write"], run: () => goto("files") },
    { id: "backup", name: "지금 저장", art: "c-backup", show: p.backups, run: () => void backup() },
    { id: "help", name: "문제가 생겼어요", art: "ai/hero", show: true, run: () => setOpen("help") },
  ] as Act[]).filter((a) => a.show);

  const big = "rounded-2xl border-2 border-line bg-white/[0.03] px-4 py-4 text-lg font-bold transition hover:border-accent hover:bg-accent/10 disabled:opacity-40";
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
        {acts.map((a) => {
          const wait = a.live && !on;
          return (
            <button key={a.id} type="button" disabled={wait || busy === a.id} title={wait ? "서버를 켠 뒤에 할 수 있어요" : undefined} onClick={a.run}
              className="group flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-2xl border-2 border-line bg-white/[0.03] px-1.5 py-1.5 text-center transition hover:-translate-y-0.5 hover:border-accent hover:bg-accent/10 disabled:translate-y-0 disabled:border-line disabled:bg-transparent disabled:opacity-40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/img/${a.art}.webp`} alt="" className="art h-11 w-14 object-contain md:h-14 md:w-16 transition group-hover:scale-110" />
              <span className="w-full text-sm font-bold leading-tight">{busy === a.id ? "하는 중…" : a.name}</span>
            </button>
          );
        })}
      </div>

      <Modal open={open === "game"} onClose={() => setOpen(null)} title="무엇을 바꿀까요?">
        <div className="space-y-6">
          {GAME.map((g) => (
            <div key={g.title}>
              <div className="mb-2 text-base font-bold text-muted">{g.title}</div>
              <div className="grid grid-cols-2 gap-2">{g.opts.map(([label, cmds]) => <button key={label} disabled={!!busy} onClick={() => void send(label, cmds, `${label}${ro(label)} 바꿨어요.`)} className={big}>{busy === label ? "바꾸는 중…" : label}</button>)}</div>
            </div>
          ))}
          <button onClick={() => { setOpen(null); goto("game", "rules"); }} className="w-full py-2 text-base font-semibold text-accent">더 많은 규칙 보기</button>
        </div>
      </Modal>

      <Modal open={open === "admin"} onClose={() => setOpen(null)} title="누구를 관리자로 할까요?">
        <p className="mb-4 text-base text-muted">관리자는 모든 명령어를 쓸 수 있어요. 믿는 사람만 골라 주세요.</p>
        {people.length > 0 && (
          <div className="mb-5 grid gap-2 sm:grid-cols-2">
            {people.map((n) => (
              <button key={n} disabled={!!busy} onClick={() => void admin(n)} className={cx(big, "flex items-center gap-3 text-left")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`https://mc-heads.net/avatar/${encodeURIComponent(n)}/64`} alt="" className="h-11 w-11 rounded-lg bg-white/10" /><span className="truncate">{n}</span>
              </button>
            ))}
          </div>
        )}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void admin(name.trim()); }}>
          <input value={name} onChange={(e) => setName(e.target.value.replace(/[^A-Za-z0-9_.]/g, ""))} maxLength={17} placeholder="마크 닉네임 직접 적기" aria-label="마크 닉네임" className="min-w-0 flex-1 rounded-2xl border-2 border-line bg-black/30 px-5 py-4 text-lg font-bold outline-none focus:border-accent" />
          <button disabled={name.length < 3 || !!busy} className="rounded-2xl bg-white px-6 text-lg font-bold text-[#05060a] disabled:opacity-40">정하기</button>
        </form>
      </Modal>

      <Modal open={open === "help"} onClose={() => setOpen(null)} title="어떤 문제인가요?">
        <div className="grid gap-2">{(TROUBLE[s.category] ?? COMMON).map(([label, prompt]) => <button key={label} onClick={() => tell(prompt)} className={cx(big, "text-left")}>{label}</button>)}</div>
        {p.ai && (
          <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (help.trim()) tell(`${help.trim()} 확인하고 고쳐 줘.`); }}>
            <input value={help} onChange={(e) => setHelp(e.target.value)} maxLength={500} placeholder="직접 적기" aria-label="문제 직접 적기" className="min-w-0 flex-1 rounded-2xl border-2 border-line bg-black/30 px-5 py-4 text-lg outline-none focus:border-accent" />
            <button disabled={!help.trim()} className="rounded-2xl bg-white px-6 text-lg font-bold text-[#05060a] disabled:opacity-40">보내기</button>
          </form>
        )}
        <p className="mt-4 text-sm text-muted">{p.ai ? "AI 가 로그를 읽고 원인을 찾아서 고쳐 줘요." : "고객지원으로 이어져요."}</p>
      </Modal>
    </>
  );
}
