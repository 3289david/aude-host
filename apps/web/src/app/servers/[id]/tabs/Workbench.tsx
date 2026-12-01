"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx, toast } from "@/components/ui";
import { Console, type LiveStats } from "./Console";
import type { ServerInfo } from "../types";

/** AI 대화 기록 (OpenRouter · OpenAI 형식) */
type Msg =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };
type Action = { id: string; tool: string; input: unknown; risk: string; status: string };
type Usage = { pct: number; resetAt: string | null; windowHours: number };
type Mode = "cmd" | "ai";

/**
 * 마크 명령어 모음. run: 바로 실행 / fill: 입력칸에 넣고 이어서 쓰게 (닉네임 등)
 */
type Cmd = { label: string; run?: string; fill?: string };
const MC_COMMANDS: { group: string; items: Cmd[] }[] = [
  { group: "시간 · 날씨", items: [
    { label: "☀️ 아침", run: "time set day" }, { label: "🌞 정오", run: "time set noon" }, { label: "🌙 밤", run: "time set night" }, { label: "🌑 자정", run: "time set midnight" },
    { label: "🌤️ 맑게", run: "weather clear" }, { label: "🌧️ 비", run: "weather rain" }, { label: "⛈️ 천둥", run: "weather thunder" },
    { label: "⏸️ 시간 멈추기", run: "gamerule doDaylightCycle false" }, { label: "▶️ 시간 흐르기", run: "gamerule doDaylightCycle true" },
  ] },
  { group: "서버", items: [
    { label: "💾 지금 저장", run: "save-all" }, { label: "👥 접속자", run: "list" }, { label: "📈 TPS", run: "tps" }, { label: "🩺 렉 진단 (spark)", run: "spark health" },
    { label: "🧩 플러그인 목록", run: "plugins" }, { label: "🏷️ 버전", run: "version" }, { label: "📢 공지", fill: "say " },
    { label: "🎬 화면 제목 공지", fill: 'title @a title {"text":"' }, { label: "🔇 자동 저장 끄기", run: "save-off" }, { label: "🔊 자동 저장 켜기", run: "save-on" },
  ] },
  { group: "플레이어", items: [
    { label: "⭐ OP 주기", fill: "op " }, { label: "☆ OP 해제", fill: "deop " }, { label: "👢 추방", fill: "kick " }, { label: "⛔ 밴", fill: "ban " }, { label: "✅ 밴 해제", fill: "pardon " },
    { label: "🛡️ 화이트리스트 추가", fill: "whitelist add " }, { label: "➖ 화이트리스트 빼기", fill: "whitelist remove " },
    { label: "🗡️ 서바이벌", fill: "gamemode survival " }, { label: "🧱 크리에이티브", fill: "gamemode creative " }, { label: "👻 관전", fill: "gamemode spectator " }, { label: "🗺️ 모험", fill: "gamemode adventure " },
    { label: "🌀 순간이동", fill: "tp " }, { label: "🎒 아이템 주기", fill: "give " }, { label: "✨ 경험치 주기", fill: "xp add " },
    { label: "❤️ 회복", fill: "effect give " }, { label: "🍗 배고픔 채우기", fill: "effect give @a saturation 1 10" }, { label: "🧹 인벤토리 비우기", fill: "clear " },
  ] },
  { group: "월드", items: [
    { label: "🕊️ 평화", run: "difficulty peaceful" }, { label: "🙂 쉬움", run: "difficulty easy" }, { label: "😐 보통", run: "difficulty normal" }, { label: "😈 어려움", run: "difficulty hard" },
    { label: "📍 스폰 여기로", fill: "setworldspawn " }, { label: "🧱 월드 경계", fill: "worldborder set " },
    { label: "🧹 떨어진 아이템 청소", run: "kill @e[type=minecraft:item]" }, { label: "💥 화살 · 경험치 구슬 청소", run: "kill @e[type=minecraft:arrow]" },
    { label: "🎲 시드 보기", run: "seed" },
  ] },
  { group: "화이트리스트", items: [
    { label: "🛡️ 켜기", run: "whitelist on" }, { label: "🔓 끄기", run: "whitelist off" }, { label: "📋 목록", run: "whitelist list" }, { label: "🔄 다시 읽기", run: "whitelist reload" },
  ] },
];

/** 콘솔 + AI 한 창: 위에서 명령어 / AI 를 고르고, 아래 한 입력칸에 쓴다 */
export function Workbench({ s, onStats, startAi }: { s: ServerInfo; onStats?: (x: Partial<LiveStats>) => void; startAi?: boolean }) {
  const mc = s.category === "MINECRAFT";
  const canCmd = s.permissions["console.write"];
  const canAi = s.permissions.ai;
  const [mode, setMode] = useState<Mode>(startAi && canAi ? "ai" : canCmd ? "cmd" : "ai");
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const sender = useRef<((c: string) => void) | null>(null);
  const onSender = useCallback((fn: (c: string) => void) => { sender.current = fn; }, []);

  // AI
  const usage = useApi<Usage>(canAi ? "/api/ai/usage" : null);
  const actions = useApi<Action[]>(canAi ? `/api/servers/${s.id}/ai/actions` : null);
  const [chatId, setChatId] = useState<string | undefined>();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [sending, setSending] = useState(false);
  const { busy, run } = useAction();
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!canAi) return;
    void api<{ id: string }[]>(`/api/servers/${s.id}/ai/chat`).then(async (list) => {
      if (!list[0]) return;
      const c = await api<{ messages: Msg[] }>(`/api/servers/${s.id}/ai/chat?chatId=${list[0].id}`);
      setChatId(list[0].id); setMsgs(Array.isArray(c.messages) ? c.messages : []);
    }).catch(() => undefined);
  }, [s.id, canAi]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [msgs, sending, mode]);
  // 바깥을 누르면 명령어 목록 닫기
  useEffect(() => {
    if (!menu) return;
    const off = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    window.addEventListener("mousedown", off);
    return () => window.removeEventListener("mousedown", off);
  }, [menu]);

  const u = usage.data;
  const full = (u?.pct ?? 0) >= 100;
  const pending = (actions.data ?? []).filter((a) => a.status === "PENDING_APPROVAL");

  const runCmd = (c: string) => {
    if (!sender.current) return toast.err(new Error("콘솔에 연결하는 중이에요."));
    sender.current(c);
  };
  const pick = (c: Cmd) => {
    setMenu(false); setQ("");
    if (c.run) { runCmd(c.run); return; }
    setMode("cmd"); setText(c.fill ?? "");
    setTimeout(() => { inputRef.current?.focus(); const n = inputRef.current?.value.length ?? 0; inputRef.current?.setSelectionRange(n, n); }, 0);
  };
  const askAi = async (m: string) => {
    setSending(true);
    setMsgs((v) => [...v, { role: "user", content: m }]);
    try {
      const r = await api<{ chatId: string }>(`/api/servers/${s.id}/ai/chat`, { body: { message: m, chatId } });
      setChatId(r.chatId);
      const c = await api<{ messages: Msg[] }>(`/api/servers/${s.id}/ai/chat?chatId=${r.chatId}`);
      setMsgs(c.messages);
    } catch (e) { toast.err(e); setMsgs((v) => v.slice(0, -1)); setText(m); }
    finally { setSending(false); void usage.reload(); void actions.reload(); }
  };
  const submit = () => {
    const m = text.trim();
    if (!m) return;
    setText("");
    if (mode === "cmd") runCmd(m.replace(/^\//, ""));
    else if (!sending && !full) void askAi(m);
  };
  const decide = (a: Action, approve: boolean) => run(a.id, async () => { await api(`/api/servers/${s.id}/ai/actions/${a.id}`, { body: { approve } }); await actions.reload(); }, approve ? "실행했어요." : "취소했어요.");
  const resetAt = u?.resetAt ? new Date(u.resetAt).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) : "";
  const groups = MC_COMMANDS.map((g) => ({ ...g, items: g.items.filter((c) => !q.trim() || `${c.label} ${c.run ?? c.fill}`.toLowerCase().includes(q.trim().toLowerCase())) })).filter((g) => g.items.length);

  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
      {/* 위: 명령어 / AI 고르기 */}
      {canCmd && canAi && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
          <div className="flex rounded-full bg-white/[0.06] p-0.5 text-sm font-semibold">
            {(["cmd", "ai"] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); inputRef.current?.focus(); }}
                className={cx("rounded-full px-4 py-1.5 transition", mode === m ? (m === "ai" ? "bg-accent text-white" : "bg-white text-[#05060a]") : "text-muted hover:text-white")}>{m === "cmd" ? "명령어" : "AI"}</button>
            ))}
          </div>
          {mode === "ai" && (
            <div className="flex items-center gap-3 text-xs text-muted">
              {u && <span className={cx("tabular-nums", full ? "text-bad" : "")} title={`${u.windowHours}시간 기준`}>사용량 {u.pct}%</span>}
              {msgs.length > 0 && <button onClick={() => { setChatId(undefined); setMsgs([]); }} className="hover:text-white">새 대화</button>}
            </div>
          )}
        </div>
      )}

      {s.permissions["console.read"]
        ? <Console serverId={s.id} canWrite={canCmd} onStats={onStats} hideInput onSender={onSender} height={mode === "ai" ? 220 : 400} />
        : <div className="grid h-40 place-items-center text-sm text-muted">콘솔을 볼 권한이 없어요.</div>}

      {/* AI 대화 (AI 모드) */}
      {mode === "ai" && canAi && (
        <div ref={scroller} className="max-h-80 min-h-[120px] space-y-3 overflow-y-auto border-t border-line bg-black/20 px-4 py-3">
          {msgs.length === 0 && !sending && <p className="py-6 text-center text-sm text-muted">무엇이든 부탁해 보세요.</p>}
          {msgs.map((m, i) => <Line key={i} m={m} />)}
          {sending && <div className="flex gap-1 pl-1"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60 [animation-delay:120ms]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60 [animation-delay:240ms]" /></div>}
          {pending.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1"><span className="block text-xs font-bold text-warn">확인이 필요해요</span><span className="block truncate font-mono text-xs" title={JSON.stringify(a.input)}>{a.tool} {JSON.stringify(a.input)}</span></span>
              <button disabled={busy === a.id} onClick={() => void decide(a, true)} className="rounded-full bg-white px-4 py-1.5 font-bold text-[#05060a]">실행</button>
              <button disabled={busy === a.id} onClick={() => void decide(a, false)} className="rounded-full px-3 py-1.5 text-muted hover:text-white">취소</button>
            </div>
          ))}
        </div>
      )}

      {/* 입력 */}
      {(canCmd || canAi) && (
        <div className="relative border-t border-line bg-black/30 p-2.5">
          {/* 위로 열리는 명령어 목록 */}
          {menu && (
            <div ref={menuRef} className="absolute inset-x-2.5 bottom-full z-30 mb-2 max-h-[min(60vh,440px)] overflow-y-auto rounded-2xl border border-line bg-[#0e1018] p-3 shadow-[0_-20px_60px_-20px_rgba(0,0,0,.8)]">
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="명령어 찾기" className="mb-3 w-full rounded-xl border border-line bg-white/[0.04] px-3 py-2 text-sm outline-none focus:border-accent" />
              {groups.map((g) => (
                <div key={g.group} className="mb-3 last:mb-0">
                  <div className="mb-1.5 px-1 text-[11px] font-semibold text-muted">{g.group}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {g.items.map((c) => (
                      <button key={c.label} onClick={() => pick(c)} title={c.run ?? `${c.fill}…`}
                        className="rounded-full border border-line bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-white/80 transition hover:border-accent/60 hover:text-white">
                        {c.label}{c.fill && <span className="ml-1 text-muted">…</span>}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {!groups.length && <p className="py-4 text-center text-sm text-muted">찾는 명령어가 없어요.</p>}
            </div>
          )}
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            {canCmd && mc && (
              <button type="button" onClick={() => setMenu((v) => !v)} className={cx("shrink-0 rounded-xl border px-3 py-2 text-sm font-semibold transition", menu ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>⚡ 명령어 {menu ? "▾" : "▴"}</button>
            )}
            {mode === "cmd" && <span className="font-mono text-sm font-bold text-accent">&gt;</span>}
            <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false} maxLength={mode === "cmd" ? 1000 : 4000}
              placeholder={mode === "cmd" ? "명령어 입력 후 Enter" : full ? `AI 사용량을 다 썼어요. ${resetAt}부터 다시 쓸 수 있어요.` : "AI 에게 부탁하기"}
              className={cx("min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-white/25", mode === "cmd" && "font-mono")} />
            <button disabled={!text.trim() || (mode === "ai" && (sending || full))} aria-label="보내기" className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-xl text-lg font-bold transition hover:-translate-y-px disabled:opacity-30", mode === "ai" ? "bg-accent text-white" : "bg-white text-[#05060a]")}>↑</button>
          </form>
        </div>
      )}
    </div>
  );
}

/** AI 대화 한 줄 */
function Line({ m }: { m: Msg }) {
  if (m.role === "user") return <div className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-sm text-white">{m.content}</div></div>;
  if (m.role === "tool") return (
    <details className="pl-1 text-xs text-muted"><summary className={cx("cursor-pointer", m.content.startsWith("오류") && "text-bad")}>{m.content.startsWith("오류") ? "작업 실패 · 자세히" : "작업 결과 · 자세히"}</summary>
      <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-black/40 p-3">{m.content.slice(0, 4000)}</pre></details>
  );
  return (
    <div className="space-y-1.5">
      {m.tool_calls?.map((c) => <div key={c.id} className="flex items-center gap-2 pl-1 text-xs text-muted"><span className="h-1.5 w-1.5 rounded-full bg-accent" />작업: <span className="font-mono">{c.function.name}</span></div>)}
      {m.content?.trim() && <div className="max-w-[90%] whitespace-pre-wrap rounded-2xl rounded-tl-md bg-white/[0.06] px-3.5 py-2 text-sm leading-6">{m.content}</div>}
    </div>
  );
}
