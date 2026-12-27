"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx, toast, ask } from "@/components/ui";
import { Console, type LiveStats } from "./Console";
import type { ServerInfo } from "../types";
import { McCommandMenu, InlineCommand, type Cmd } from "./McCommands";

/** AI 대화 기록 (OpenRouter · OpenAI 형식) */
type Msg =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };
type Action = { id: string; tool: string; input: unknown; risk: string; status: string };
type Usage = { pct: number; resetAt: string | null; windowHours: number };
type Mode = "cmd" | "ai";

/** 콘솔 + AI 한 창: 위에서 명령어 / AI 를 고르고, 아래 한 입력칸에 쓴다 */
export function Workbench({ s, onStats, startAi }: { s: ServerInfo; onStats?: (x: Partial<LiveStats>) => void; startAi?: boolean }) {
  const mc = s.category === "MINECRAFT";
  const canCmd = s.permissions["console.write"];
  const canAi = s.permissions.ai;
  const [mode, setMode] = useState<Mode>(startAi && canAi ? "ai" : canCmd ? "cmd" : "ai");
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  // 명령어 목록에서 고른, 값이 필요한 명령어 (입력줄에서 고른다)
  const [picked, setPicked] = useState<Cmd | null>(null);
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
  const [aiAuto, setAiAuto] = useState(s.aiAuto);
  const scroller = useRef<HTMLDivElement>(null);

  // 이전 대화 목록 (첫 화면에서 골라 이어간다)
  const [chats, setChats] = useState<{ id: string; title: string | null; updatedAt: string }[]>([]);
  const loadChats = useCallback(() => {
    if (!canAi) return;
    void api<{ id: string; title: string | null; updatedAt: string }[]>(`/api/servers/${s.id}/ai/chat`).then(setChats).catch(() => undefined);
  }, [s.id, canAi]);
  useEffect(loadChats, [loadChats]);
  const openChat = async (id: string) => {
    const c = await api<{ messages: Msg[] }>(`/api/servers/${s.id}/ai/chat?chatId=${id}`).catch((e) => { toast.err(e); return null; });
    if (!c) return;
    setChatId(id); setMsgs(Array.isArray(c.messages) ? c.messages : []);
    setTimeout(() => inputRef.current?.focus(), 0);
  };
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
  const ai = mode === "ai";

  const runCmd = (c: string) => {
    if (!sender.current) return toast.err(new Error("콘솔에 연결하는 중이에요."));
    sender.current(c);
  };
  // 명령어 목록에서 고른 것 실행 (여러 줄이면 차례로)
  const runPicked = (list: string[]) => {
    setMenu(false); setPicked(null);
    setTimeout(() => inputRef.current?.focus(), 0);
    list.forEach((c, i) => setTimeout(() => runCmd(c), i * 150));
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
  // 콘솔 오류 카드의 "AI 로 고치기": AI 로 바꾸고 바로 물어본다
  const askRef = useRef(askAi);
  askRef.current = askAi;
  useEffect(() => {
    const on = (e: Event) => {
      const m = (e as CustomEvent<string>).detail;
      if (!canAi) return toast.err(new Error("AI 를 쓸 권한이 없어요."));
      setMode("ai"); void askRef.current(m);
    };
    window.addEventListener("aude:askai", on);
    return () => window.removeEventListener("aude:askai", on);
  }, [canAi]);
  const submit = () => {
    const m = text.trim();
    if (!m) return;
    setText("");
    if (mode === "cmd") runCmd(m.replace(/^\//, ""));
    else if (!sending && !full) void askAi(m);
  };
  const decide = (a: Action, approve: boolean) => run(a.id, async () => { await api(`/api/servers/${s.id}/ai/actions/${a.id}`, { body: { approve } }); await actions.reload(); }, approve ? "실행했어요." : "취소했어요.");
  const resetAt = u?.resetAt ? new Date(u.resetAt).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) : "";

  return (
    <div className={cx("overflow-hidden rounded-3xl border border-line", ai ? "bg-[#07080c]" : "bg-white/[0.02]")}>
      {/* 위: 명령어 / AI 고르기 (AI 모드에선 CLI 화면 안에 들어간다) */}
      {canCmd && canAi && (
        <div className={cx("flex items-center justify-between gap-3 px-3 py-2", !ai && "border-b border-line")}>
          <div className={cx("flex w-fit rounded-full p-0.5 text-sm font-semibold", ai ? "bg-white/[0.04] font-mono text-xs" : "bg-white/[0.06]")}>
            {(["cmd", "ai"] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); setMenu(false); setPicked(null); inputRef.current?.focus(); }}
                className={cx("rounded-full px-4 py-1.5 transition", mode === m ? (m === "ai" ? "bg-accent text-white" : "bg-white text-[#05060a]") : "text-muted hover:text-white")}>{m === "cmd" ? "명령어" : "AI"}</button>
            ))}
          </div>
          <span className="flex items-center gap-3">
            {/* 자동 모드: 켜면 AI 가 위험한 작업도 묻지 않고 끝까지 한다 */}
            {ai && s.permissions.settings && (
              <button type="button" role="switch" aria-checked={aiAuto} title={aiAuto ? "AI 가 묻지 않고 끝까지 해요" : "위험한 작업은 먼저 물어봐요"}
                onClick={() => void run("auto", async () => { await api(`/api/servers/${s.id}`, { method: "PATCH", body: { aiAuto: !aiAuto } }); setAiAuto(!aiAuto); }, !aiAuto ? "자동 모드를 켰어요. AI 가 묻지 않고 끝까지 해요." : "자동 모드를 껐어요. 위험한 작업은 먼저 물어봐요.")}
                className={cx("flex items-center gap-2 rounded-full px-3 py-1 font-mono text-xs transition", aiAuto ? "bg-accent/20 text-accent" : "text-muted hover:text-white")}>
                <i className={cx("relative h-4 w-7 rounded-full transition", aiAuto ? "bg-accent" : "bg-white/15")}><i className={cx("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all", aiAuto ? "left-3.5" : "left-0.5")} /></i>
                자동 모드 {aiAuto ? "ON" : "OFF"}
              </button>
            )}
            {ai && msgs.length > 0 && <button onClick={() => { setChatId(undefined); setMsgs([]); loadChats(); }} className="px-2 font-mono text-xs text-muted hover:text-white">/new</button>}
          </span>
        </div>
      )}

      {/* 콘솔은 AI 모드에서도 연결을 유지하려고 숨기기만 한다 */}
      <div className={cx(mode === "ai" && "hidden")}>
        {s.permissions["console.read"]
          ? <Console serverId={s.id} canWrite={canCmd} onStats={onStats} hideInput onSender={onSender} height={400} />
          : <div className="grid h-40 place-items-center text-sm text-muted">콘솔을 볼 권한이 없어요.</div>}
      </div>

      {/* AI 대화 (AI 모드) */}
      {mode === "ai" && canAi && (
        <div ref={scroller} className="h-[460px] space-y-2.5 overflow-y-auto px-5 py-4 font-mono text-[13px] leading-6">
          {/* 첫 화면: 가운데에 사용량. 채팅을 시작하면 사라진다 */}
          {msgs.length === 0 && !sending && (
            <div className="space-y-4 text-[13px]">
              {/* 터미널처럼: 상태 줄 */}
              <div>
                <div><span className="font-bold text-accent">aude</span><span className="text-muted">@</span><span className="text-white">{s.name}</span> <span className="text-muted">~ ai</span></div>
                <div className="text-white/25">{"─".repeat(48)}</div>
                {u && (
                  <div className="whitespace-pre text-muted">
                    {"사용량  "}<span className={full ? "text-bad" : "text-accent"}>{"█".repeat(Math.round(Math.min(100, u.pct) / 5))}</span><span className="text-white/15">{"░".repeat(20 - Math.round(Math.min(100, u.pct) / 5))}</span>
                    {"  "}<span className={full ? "text-bad" : "text-white"}>{String(u.pct).padStart(3)}%</span>
                  </div>
                )}
                {u && <div className="whitespace-pre text-muted">{"초기화  "}{full && resetAt ? `${resetAt}에 다시 쓸 수 있어요` : `${u.windowHours}시간 단위`}</div>}
                <div className="text-white/25">{"─".repeat(48)}</div>
              </div>

              {/* 이렇게 부탁해 보세요 */}
              <div>
                <div className="text-muted"># 이렇게 부탁해 보세요</div>
                {(mc ? ["렉 원인 찾아줘", "플러그인 추천해줘", "최근 오류 정리해줘"] : ["최근 오류 정리해줘", "메모리 사용량 확인해줘", "재시작해줘"]).map((q) => (
                  <button key={q} onClick={() => { setText(q); inputRef.current?.focus(); }} className="group block text-left text-white/70 hover:text-white">
                    <span className="text-accent/60 group-hover:text-accent">$ </span>{q}
                  </button>
                ))}
              </div>

              {/* 최근 대화 */}
              {chats.length > 0 && (
                <div>
                  <div className="text-muted"># 최근 대화 · 누르면 이어서</div>
                  {chats.slice(0, 6).map((c) => (
                    <button key={c.id} onClick={() => void openChat(c.id)} className="group flex w-full max-w-2xl gap-2 text-left">
                      <span className="text-accent/60 group-hover:text-accent">›</span>
                      <span className="min-w-0 flex-1 truncate text-white/70 group-hover:text-white group-hover:underline">{c.title?.trim() || "대화"}</span>
                      <span className="shrink-0 text-muted">{ago(c.updatedAt)}</span>
                    </button>
                  ))}
                </div>
              )}
              <div className="text-muted">아래에 입력하면 새 대화를 시작해요<i className="ml-1 inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-accent" /></div>
            </div>
          )}
          {msgs.map((m, i) => <Line key={i} m={m} />)}
          {sending && <div className="text-muted">생각하는 중 <i className="inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-accent" /></div>}
          {pending.map((a) => (
            <div key={a.id} className="border-l-2 border-warn pl-3">
              <div className="text-warn">? 실행해도 될까요</div>
              <div className="truncate text-white/70" title={JSON.stringify(a.input)}>{a.tool} {JSON.stringify(a.input)}</div>
              <div className="mt-1 flex gap-3">
                <button disabled={busy === a.id} onClick={() => void decide(a, true)} className="text-ok hover:underline">[실행]</button>
                <button disabled={busy === a.id} onClick={() => void decide(a, false)} className="text-muted hover:text-white hover:underline">[취소]</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 자주 쓰는 명령: 눌러서 바로 */}
      {canCmd && mc && mode === "cmd" && <QuickCmds run={runCmd} />}

      {/* 입력 */}
      {(canCmd || canAi) && (
        <div className={cx("relative p-2.5", ai ? "mx-3 mb-3 rounded-2xl border border-white/10" : "border-t border-line bg-black/30")}>
          {/* 위로 열리는 명령어 목록 */}
          {menu && (
            <div ref={menuRef} className="absolute inset-x-2.5 bottom-full z-30 mb-2 max-h-[min(60vh,440px)] overflow-y-auto rounded-2xl border border-line bg-[#0e1018] p-3 shadow-[0_-20px_60px_-20px_rgba(0,0,0,.8)]">
              <McCommandMenu onRun={runPicked} onPick={(c) => { setMenu(false); setPicked(c); }} />
            </div>
          )}
          {picked && mode === "cmd" ? (
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-accent">&gt;</span>
              <InlineCommand key={picked.label} serverId={s.id} cmd={picked} onRun={runPicked} onCancel={() => { setPicked(null); setTimeout(() => inputRef.current?.focus(), 0); }} />
            </div>
          ) : (
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            {canCmd && mc && mode === "cmd" && (
              <button type="button" onClick={() => setMenu((v) => !v)} className={cx("shrink-0 rounded-xl border px-3 py-2 text-sm font-semibold transition", menu ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>명령어 {menu ? "▾" : "▴"}</button>
            )}
            <span className="font-mono text-sm font-bold text-accent">&gt;</span>
            <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false} maxLength={mode === "cmd" ? 1000 : 4000}
              placeholder={mode === "cmd" ? "명령어 입력 후 Enter" : full ? `AI 사용량을 다 썼어요. ${resetAt}부터 다시 쓸 수 있어요.` : "AI 에게 부탁하기"}
              className="min-w-0 flex-1 bg-transparent py-2 font-mono text-sm outline-none placeholder:text-white/25" />
            <button disabled={!text.trim() || (mode === "ai" && (sending || full))} aria-label="보내기" className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-xl text-lg font-bold transition hover:-translate-y-px disabled:opacity-30", mode === "ai" ? "bg-accent text-white" : "bg-white text-[#05060a]")}>↑</button>
          </form>
          )}
        </div>
      )}
    </div>
  );
}

/** "3시간 전" 같은 짧은 시간 */
function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  if (m < 1440) return `${Math.round(m / 60)}시간 전`;
  return `${Math.round(m / 1440)}일 전`;
}

/** AI 대화 한 줄 (CLI 처럼) */
function Line({ m }: { m: Msg }) {
  if (m.role === "user") return <div className="whitespace-pre-wrap pt-1 text-white"><span className="mr-2 font-bold text-accent">&gt;</span>{m.content}</div>;
  if (m.role === "tool") {
    const bad = m.content.startsWith("오류");
    return (
      <details className="pl-4 text-xs text-muted"><summary className={cx("cursor-pointer select-none", bad && "text-bad")}>{bad ? "  실패 · 자세히" : "  결과 · 자세히"}</summary>
        <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap border-l border-line pl-3">{m.content.slice(0, 4000)}</pre></details>
    );
  }
  return (
    <div className="space-y-1">
      {m.tool_calls?.map((c) => <div key={c.id} className="pl-4 text-xs text-muted"><span className="text-accent">●</span> {c.function.name}</div>)}
      {m.content?.trim() && <div className="whitespace-pre-wrap text-white/85">{m.content}</div>}
    </div>
  );
}

/** 마크 서버에서 자주 쓰는 명령: 이름이 필요하면 물어보고 보낸다 */
const QUICK: { label: string; cmd: string; ask?: string }[] = [
  { label: "모두에게 알리기", cmd: "say {}", ask: "모두에게 보낼 말" },
  { label: "누가 있는지 보기", cmd: "list" },
  { label: "관리자 권한 주기", cmd: "op {}", ask: "관리자로 만들 닉네임" },
  { label: "크리에이티브로", cmd: "gamemode creative {}", ask: "바꿀 닉네임" },
  { label: "서바이벌로", cmd: "gamemode survival {}", ask: "바꿀 닉네임" },
  { label: "낮으로", cmd: "time set day" },
  { label: "밤으로", cmd: "time set night" },
  { label: "비 그치기", cmd: "weather clear" },
  { label: "지금 저장", cmd: "save-all" },
  { label: "내보내기", cmd: "kick {}", ask: "내보낼 닉네임" },
];
function QuickCmds({ run }: { run: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5 border-t border-line px-3 py-2.5">
      {QUICK.map((q) => (
        <button key={q.label} type="button" onClick={async () => {
          if (!q.ask) return run(q.cmd);
          const v = (await ask.prompt(q.ask))?.trim();
          if (v) run(q.cmd.replace("{}", v));
        }} className="rounded-full border border-white/12 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-white/80 transition hover:border-white/35 hover:text-white">{q.label}</button>
      ))}
    </div>
  );
}
