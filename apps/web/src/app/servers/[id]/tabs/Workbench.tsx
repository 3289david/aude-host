"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx, toast } from "@/components/ui";
import { Console, type LiveStats, type Usage as Load } from "./Console";
import { UsageCards } from "./UsageCards";
import type { ServerInfo } from "../types";
import { AI_SCREENS } from "@aude/core/aiScreens";
import { McCommandMenu, InlineCommand, type Cmd } from "./McCommands";

/** AI 대화 기록 (OpenRouter · OpenAI 형식) */
type Msg =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };
type Action = { id: string; chatId: string | null; tool: string; label?: string; input: unknown; risk: string; status: string };
type Usage = { pct: number; resetAt: string | null; windowHours: number; paid?: boolean; /** AI 를 쓸 준비가 됐는지 */ ready?: boolean };
type Chat = { messages: Msg[]; running: boolean; error: string | null; labels: Record<string, string> };
/** 승인한 뒤 이어서 하게 할 때 보내는 말 (@aude/core/ai 의 RESUME_MESSAGE 와 같다) */
const RESUME = "[승인 결과] 방금 승인한 작업의 결과를 확인하고 남은 일을 이어서 해 주세요.";
type Mode = "cmd" | "ai";

/** 콘솔 + AI 한 창: 위에서 명령어 / AI 를 고르고, 아래 한 입력칸에 쓴다 */
export function Workbench({ s, onStats, startAi, state, load }: { s: ServerInfo; state?: string | null; /** CPU · 메모리 · 저장공간 */ load?: Load[]; onStats?: (x: Partial<LiveStats>) => void; startAi?: boolean }) {
  const mc = s.category === "MINECRAFT";
  const canCmd = s.permissions["console.write"];
  const canAi = s.permissions.ai;
  const [mode, setMode] = useState<Mode>(startAi && canAi ? "ai" : canCmd ? "cmd" : "ai");
  // 위쪽 메뉴의 콘솔 / AI 를 누르면 이 창의 모드도 바뀐다
  useEffect(() => {
    const on = (e: Event) => { const m = (e as CustomEvent<Mode>).detail; if (m !== "ai" || canAi) setMode(m); };
    window.addEventListener("aude:mode", on);
    return () => window.removeEventListener("aude:mode", on);
  }, [canAi]);
  const [text, setText] = useState("");
  const [menu, setMenu] = useState(false);
  // 명령어 목록에서 고른, 값이 필요한 명령어 (입력줄에서 고른다)
  const [picked, setPicked] = useState<Cmd | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const sender = useRef<((c: string) => void) | null>(null);
  const onSender = useCallback((fn: (c: string) => void) => { sender.current = fn; }, []);

  // 스크롤 없이 입력칸까지 보이게: 이 창 위에 있는 것들을 뺀 만큼만 콘솔 높이로 쓴다
  const frame = useRef<HTMLDivElement>(null);
  const [conH, setConH] = useState(260);
  useLayoutEffect(() => {
    const fit = () => {
      const el = frame.current;
      if (!el || !el.offsetParent) return; // 다른 메뉴를 보는 중이라 숨겨져 있으면 그대로
      // 콘솔은 AI 모드에서 숨기기만 하므로, 지금 보이는 칸을 재야 한다
      const box = [...el.querySelectorAll<HTMLElement>("[data-con]")].find((x) => x.offsetHeight > 0)?.offsetHeight ?? 0;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const under = parseFloat(getComputedStyle(el.closest("main") ?? el).paddingBottom) || 16;
      setConH(Math.max(window.innerWidth < 640 ? (mode === "ai" ? 320 : 220) : 260, Math.min(680, Math.round(window.innerHeight - top - (el.offsetHeight - box) - under))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (frame.current?.parentElement) ro.observe(frame.current.parentElement);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, [mode]);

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
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<{ text: string; ask: string } | null>(null);
  // 지금 화면에 띄운 대화. 다른 대화를 열면 앞 대화의 결과는 화면에 쓰지 않는다
  const openId = useRef<string | undefined>(undefined);
  const show = (id: string | undefined) => { openId.current = id; setChatId(id); };
  useEffect(() => () => { openId.current = undefined; }, []);
  /** AI 가 답을 마칠 때까지 기록을 읽어 온다. 하고 있는 일이 하나씩 보인다 */
  const follow = async (id: string, ask = "") => {
    let miss = 0;
    while (openId.current === id) {
      const c = await api<Chat>(`/api/servers/${s.id}/ai/chat?chatId=${id}`).catch(() => null);
      if (openId.current !== id) return;
      if (!c) { if (++miss >= 5) { setSending(false); setFailed({ text: "연결이 끊겼어요. 잠시 뒤 다시 열어 주세요.", ask: "" }); return; } }
      else {
        miss = 0;
        setLabels(c.labels); setSending(c.running);
        if (c.messages.length) setMsgs((v) => (c.running && c.messages.length < v.length ? v : c.messages)); // 방금 보낸 말이 잠깐 사라지지 않게
        if (!c.running) { if (c.error) setFailed({ text: c.error, ask }); void usage.reload(); void actions.reload(); window.dispatchEvent(new Event("aude:changed")); return; }
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
  };
  const openChat = async (id: string) => { show(id); setFailed(null); await follow(id); setTimeout(() => inputRef.current?.focus(), 0); };
  useEffect(() => { scroller.current?.scrollTo({ top: msgs.length ? scroller.current.scrollHeight : 0 }); }, [msgs, sending, mode, failed, actions.data]);
  // 바깥을 누르면 명령어 목록 닫기
  useEffect(() => {
    if (!menu) return;
    const off = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    window.addEventListener("mousedown", off);
    return () => window.removeEventListener("mousedown", off);
  }, [menu]);

  const u = usage.data;
  const full = (u?.pct ?? 0) >= 100;
  // 다른 대화의 승인은 그 대화에서 묻는다
  const pending = (actions.data ?? []).filter((a) => a.status === "PENDING_APPROVAL" && (!a.chatId || a.chatId === chatId));
  const notReady = usage.data?.ready === false;
  const buttons = sending ? null : nextButtons(msgs);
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
    if (sending) return toast.err(new Error("앞에 부탁한 일을 아직 하고 있어요."));
    setSending(true); setFailed(null);
    setMsgs((v) => { const last = v.at(-1); return last?.role === "user" && last.content === m ? v : [...v, { role: "user", content: m }]; });
    const from = openId.current;
    try {
      const r = await api<{ chatId: string }>(`/api/servers/${s.id}/ai/chat`, { body: { message: m, chatId } });
      if (openId.current !== from) return;
      show(r.chatId);
      await follow(r.chatId, m);
    } catch (e) { setSending(false); setFailed({ text: e instanceof Error ? e.message : "보내지 못했어요.", ask: m }); }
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
    else if (!sending && !full && !notReady) void askAi(m);
    else setText(m);
  };
  const decide = (a: Action, approve: boolean) => run(a.id, async () => {
    await api(`/api/servers/${s.id}/ai/actions/${a.id}`, { body: { approve } });
    await actions.reload();
    window.dispatchEvent(new Event("aude:changed"));
    // 마지막 승인이면 AI 가 결과를 보고 이어서 한다
    if (approve && a.chatId && a.chatId === chatId && pending.length === 1) void askAi(RESUME);
  }, approve ? "실행했어요." : "취소했어요.");
  const resetAt = u?.resetAt ? new Date(u.resetAt).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) : "";

  return (
    <div className="space-y-2.5 md:space-y-3">
    {!ai && load && s.permissions["console.read"] && <UsageCards list={load} />}
    <div ref={frame} style={{ "--con-h": `${conH}px` } as React.CSSProperties} className={cx("overflow-hidden rounded-3xl border border-line", ai ? "bg-[#07080c]" : "bg-white/[0.02]")}>
      {/* 위: 명령어 / AI 고르기 (AI 모드에선 CLI 화면 안에 들어간다) */}
      {ai && canAi && (
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-1.5 sm:px-5">
          <span className="font-mono text-xs font-semibold text-accent">AI</span>
          <span className="flex items-center gap-1">
            {/* 자동 모드: 켜면 AI 가 위험한 작업도 묻지 않고 끝까지 한다 */}
            {ai && s.permissions.settings && (
              <button type="button" role="switch" aria-checked={aiAuto} title={aiAuto ? "AI 가 묻지 않고 끝까지 해요" : "위험한 작업은 먼저 물어봐요"}
                onClick={() => void run("auto", async () => { await api(`/api/servers/${s.id}`, { method: "PATCH", body: { aiAuto: !aiAuto } }); setAiAuto(!aiAuto); }, !aiAuto ? "모든 권한을 켰어요. AI 가 확인 없이 진행해요." : "모든 권한을 껐어요. 위험한 작업은 먼저 확인해요.")}
                className={cx("flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 font-mono text-xs transition", aiAuto ? "bg-accent/20 text-accent" : "text-muted hover:text-white")}>
                <i className={cx("relative h-4 w-7 rounded-full transition", aiAuto ? "bg-accent" : "bg-white/15")}><i className={cx("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all", aiAuto ? "left-3.5" : "left-0.5")} /></i>
                모든 권한 {aiAuto ? "ON" : "OFF"}
              </button>
            )}
            {ai && msgs.length > 0 && <button onClick={() => { show(undefined); setMsgs([]); setFailed(null); setSending(false); loadChats(); }} className="whitespace-nowrap rounded-full px-3 py-2 font-mono text-xs text-muted hover:text-white">새 대화</button>}
          </span>
        </div>
      )}

      {/* 콘솔은 AI 모드에서도 연결을 유지하려고 숨기기만 한다 */}
      <div className={cx(mode === "ai" && "hidden")}>
        {s.permissions["console.read"]
          ? <Console serverId={s.id} server={s} state={state} canWrite={canCmd} onStats={onStats} hideInput onSender={onSender} height="var(--con-h)" />
          : <div className="grid h-40 place-items-center text-sm text-muted">콘솔을 볼 권한이 없어요.</div>}
      </div>

      {/* AI 대화 (AI 모드) */}
      {mode === "ai" && canAi && (
        <div ref={scroller} data-con style={{ height: "var(--con-h)" }} className="space-y-3 overflow-y-auto overflow-x-hidden px-4 py-4 font-mono text-[13px] leading-6 [overflow-wrap:anywhere] [scrollbar-color:rgba(255,255,255,.2)_transparent] [scrollbar-width:thin] sm:px-5">
          {/* 첫 화면: 가운데에 사용량. 채팅을 시작하면 사라진다 */}
          {msgs.length === 0 && !sending && (
            <div className="space-y-4 text-[13px]">
              {/* 터미널처럼: 상태 줄. 글자(█ ─)로 그리면 글꼴마다 폭이 달라 깨져서 도형으로 그린다 */}
              <div>
                <div className="truncate"><span className="font-bold text-accent">aude</span><span className="text-muted">@</span><span className="text-white">{s.name}</span> <span className="text-muted">~ ai</span></div>
                <div className="my-2 max-w-md space-y-1 border-y border-dashed border-white/20 py-2 text-muted">
                  {u && (
                    <div className="flex items-center gap-3">
                      <span className="w-12 shrink-0">사용량</span>
                      <span className="flex min-w-0 flex-1 gap-[2px]" aria-hidden>{Array.from({ length: 20 }, (_, i) => <i key={i} className={cx("h-3 min-w-0 flex-1", i < Math.round(Math.min(100, u.pct) / 5) ? (full ? "bg-bad" : "bg-accent") : "bg-white/10")} />)}</span>
                      <span className={cx("w-10 shrink-0 text-right tabular-nums", full ? "text-bad" : "text-white")}>{u.pct}%</span>
                    </div>
                  )}
                  {u && <div className="flex gap-3"><span className="w-12 shrink-0">초기화</span><span className="min-w-0">{full && resetAt ? `${resetAt}에 다시 쓸 수 있어요` : `${u.windowHours}시간 단위`}</span></div>}
                  {u && u.paid === false && <div className="flex gap-3"><span className="w-12 shrink-0">한도</span><span className="min-w-0">무료 · <a href="/order?mode=pool" className="text-accent hover:underline">유료 서버는 3배</a></span></div>}
                </div>
                {notReady && <div className="text-warn">! AI 가 아직 연결되지 않았어요. 연결되면 바로 쓸 수 있어요.</div>}
              </div>

              {/* 이렇게 부탁해 보세요 */}
              <div>
                <div className="text-muted"># 이렇게 부탁해 보세요</div>
                {asks(s).map((q) => (
                  <button key={q} disabled={full || notReady} onClick={() => void askAi(q)} className="group block w-full py-1 text-left text-white/70 hover:text-white disabled:opacity-40">
                    <span className="text-accent/60 group-hover:text-accent">$ </span>{q}
                  </button>
                ))}
              </div>

              {/* 최근 대화 */}
              {chats.length > 0 && (
                <div>
                  <div className="text-muted"># 최근 대화 · 누르면 이어서</div>
                  {chats.slice(0, 6).map((c) => (
                    <button key={c.id} onClick={() => void openChat(c.id)} className="group flex w-full max-w-2xl gap-2 py-1 text-left">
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
          {msgs.map((m, i) => <Line key={i} m={m} labels={labels} />)}
          {sending && <div className="text-muted">작업하는 중 <i className="inline-block h-4 w-2 translate-y-0.5 animate-pulse bg-accent" /></div>}
          {failed && !sending && (
            <div className="border-l-2 border-bad pl-3 text-bad">{failed.text}
              {failed.ask && <button onClick={() => void askAi(failed.ask)} className="ml-3 py-1 text-white hover:underline">[다시 보내기]</button>}
            </div>
          )}
          {buttons && !failed && (
            <div className="flex flex-wrap gap-2 pt-1">
              {buttons.screens.map((k) => { const x = AI_SCREENS[k]!; return (
                <button key={k} onClick={() => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main: x.main, sub: x.sub } }))} className="rounded-lg bg-accent px-3.5 py-2 text-left font-bold text-white transition hover:-translate-y-px">{x.label.endsWith("기") ? x.label : `${x.label} 열기`}</button>
              ); })}
              {pending.length === 0 && buttons.options.map((q) => (
                <button key={q} disabled={full || notReady} onClick={() => void askAi(q)} className="rounded-lg border border-white/20 px-3.5 py-2 text-left text-white/85 transition hover:border-accent hover:text-white disabled:opacity-40">{q}</button>
              ))}
            </div>
          )}
          {pending.map((a) => (
            <div key={a.id} className="border-l-2 border-warn pl-3">
              <div className="text-warn">? 실행해도 될까요</div>
              <div className="text-white">{a.label ?? a.tool}</div>
              <div className="max-h-24 overflow-y-auto text-xs text-muted">{detail(a.input)}</div>
              <div className="mt-1 flex gap-3">
                <button disabled={!!busy || sending} onClick={() => void decide(a, true)} className="py-1.5 pr-2 text-ok hover:underline">[실행]</button>
                <button disabled={!!busy || sending} onClick={() => void decide(a, false)} className="py-1.5 pr-2 text-muted hover:text-white hover:underline">[취소]</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 입력 */}
      {(canCmd || canAi) && !(mode === "cmd" && s.category === "DATABASE") && (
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
              <button type="button" onClick={() => setMenu((v) => !v)} className={cx("shrink-0 whitespace-nowrap rounded-xl border px-3 py-2 text-sm font-semibold transition", menu ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>명령어 {menu ? "▾" : "▴"}</button>
            )}
            <span className="font-mono text-sm font-bold text-accent">&gt;</span>
            <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false} maxLength={mode === "cmd" ? 1000 : 4000}
              placeholder={mode === "cmd" ? "명령어 입력 후 Enter" : full ? `AI 사용량을 다 썼어요. ${resetAt}부터 다시 쓸 수 있어요.` : notReady ? "AI 가 아직 연결되지 않았어요" : "무엇을 해 드릴까요?"}
              className="min-w-0 flex-1 bg-transparent py-2 font-mono text-sm outline-none placeholder:text-white/25" />
            <button disabled={!text.trim() || (mode === "ai" && (sending || full || notReady))} aria-label="보내기" className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-xl text-lg font-bold transition hover:-translate-y-px disabled:opacity-30", mode === "ai" ? "bg-accent text-white" : "bg-white text-[#05060a]")}>↑</button>
          </form>
          )}
        </div>
      )}
    </div>
    </div>
  );
}

const SHOWN = '{"shown":true}';
type Args = { screen?: unknown; options?: unknown } | null;
/** 마지막 질문에 AI 가 보여 주라고 한 단추: 열 화면과 고를 답 */
function nextButtons(msgs: Msg[]) {
  const screens = new Set<string>(); let options: string[] = [];
  for (const m of msgs.slice(msgs.map((x) => x.role).lastIndexOf("user") + 1)) {
    if (m.role !== "assistant") continue;
    for (const c of m.tool_calls ?? []) {
      let a: Args = null;
      try { a = JSON.parse(c.function.arguments) as Args; } catch { continue; }
      if (c.function.name === "open_screen" && typeof a?.screen === "string" && Object.hasOwn(AI_SCREENS, a.screen)) screens.add(a.screen);
      if (c.function.name === "offer_choices" && Array.isArray(a?.options)) options = [...new Set(a.options.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 80)))].slice(0, 4);
    }
  }
  return screens.size || options.length ? { screens: [...screens].slice(0, 3), options } : null;
}

/** 처음 보는 사람도 바로 누를 수 있는 부탁 */
function asks(s: ServerInfo): string[] {
  if (s.category === "MINECRAFT") return ["서버가 잘 돌아가는지 봐줘", "다른 사람이 내 집을 못 부수게 해줘", "친구가 못 들어온대. 고쳐줘", "점검 모드 켜줘", "플러그인이 뭐야?"];
  if (s.category === "DISCORD_BOT") return ["봇을 처음부터 만들어줘", "봇이 안 켜져. 고쳐줘", "출석 체크 명령어 넣어줘", "토큰이 뭐야? 어디서 받아?", ".env가 뭐야?"];
  if (s.category === "DATABASE") return /redis|valkey|keydb/i.test(s.egg?.variant ?? "") ? ["Redis가 뭐야?", "내 봇에 연결해줘", "지금 뭐가 저장돼 있어?", "점수 순위를 저장하고 싶어"] : ["데이터베이스가 뭐야?", "내 봇에 연결해줘", "회원 목록을 저장할 곳 만들어줘", "지금 뭐가 저장돼 있어?"];
  return ["잘 돌아가는지 봐줘", "안 켜져. 고쳐줘", "내 코드 확인해줘", ".env가 뭐야?"];
}

/** "3시간 전" 같은 짧은 시간 */
function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  if (m < 1440) return `${Math.round(m / 60)}시간 전`;
  return `${Math.round(m / 1440)}일 전`;
}

/** 승인할 내용: {"path":"a"} 대신 path: a */
function detail(input: unknown) {
  if (!input || typeof input !== "object") return "";
  return Object.entries(input as Record<string, unknown>).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(" · ").slice(0, 600);
}

/** AI 답: 굵은 글씨 · 코드만 알아보고 나머지는 그대로 */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.trim().split(/```[a-zA-Z0-9]*\n?/).map((block, i) => i % 2
        ? <pre key={i} className="my-1.5 overflow-x-auto whitespace-pre border-l-2 border-accent/50 bg-white/[0.04] px-3 py-2 text-xs leading-5 [overflow-wrap:normal]">{block.trimEnd()}</pre>
        : block.trim() && (
          <div key={i} className="whitespace-pre-wrap">
            {block.trim().replace(/^#{1,6}\s+/gm, "").split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).map((x, j) =>
              x.startsWith("**") && x.length > 4 ? <b key={j} className="text-white">{x.slice(2, -2)}</b>
              : x.startsWith("`") && x.length > 2 ? <span key={j} className="text-accent">{x.slice(1, -1)}</span> : x)}
          </div>
        ))}
    </>
  );
}

/** AI 대화 한 줄 (CLI 처럼) */
function Line({ m, labels }: { m: Msg; labels: Record<string, string> }) {
  if (m.role === "user") {
    if (m.content.startsWith("[승인 결과]")) return null;
    return <div className="flex gap-2 pt-1 text-white"><span className="shrink-0 font-bold text-accent">&gt;</span><span className="min-w-0 whitespace-pre-wrap">{m.content}</span></div>;
  }
  if (m.role === "tool") {
    if (m.content === SHOWN || /^\{"shown":"[^"]*"\}$/.test(m.content)) return null; // 단추로 보여 준다
    const bad = m.content.startsWith("오류");
    return (
      <details className="!mt-0 pl-4 text-xs text-muted"><summary className={cx("w-fit cursor-pointer select-none py-1 hover:text-white", bad && "text-bad")}>{bad ? "실패 · 자세히" : "결과 · 자세히"}</summary>
        <pre className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap border-l border-line pl-3 [overflow-wrap:anywhere]">{m.content.slice(0, 4000)}</pre></details>
    );
  }
  return (
    <div className="space-y-1">
      {m.content?.trim() && <div className="text-white/85"><Rich text={m.content} /></div>}
      {m.tool_calls?.filter((c) => c.function.name !== "open_screen" && c.function.name !== "offer_choices").map((c) => <div key={c.id} className="flex gap-2 pl-4 text-xs leading-5 text-muted"><span className="shrink-0 text-accent">●</span><span className="min-w-0">{labels[c.function.name] ?? c.function.name}</span></div>)}
    </div>
  );
}
