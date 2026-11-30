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

/** 한 번 누르면 실행되는 명령 버튼 (마크) */
const MC_BUTTONS: { label: string; cmd: string | ((ask: (q: string) => string | null) => string | null); danger?: boolean }[] = [
  { label: "☀️ 낮으로", cmd: "time set day" },
  { label: "🌙 밤으로", cmd: "time set night" },
  { label: "🌤️ 맑게", cmd: "weather clear" },
  { label: "💾 저장", cmd: "save-all" },
  { label: "👥 접속자", cmd: "list" },
  { label: "📢 공지", cmd: (ask) => { const t = ask("모두에게 보낼 공지"); return t ? `say ${t}` : null; } },
  { label: "🧹 떨어진 아이템 청소", cmd: "kill @e[type=minecraft:item]" },
  { label: "🛡️ 화이트리스트 켜기", cmd: "whitelist on" },
  { label: "⭐ OP 주기", cmd: (ask) => { const n = ask("OP 를 줄 닉네임"); return n ? `op ${n}` : null; } },
  { label: "🎒 아이템 주기", cmd: (ask) => { const n = ask("받을 닉네임과 아이템 (예: Steve diamond 64)"); return n ? `give ${n}` : null; } },
];
const AI_CHIPS = ["서버가 왜 느린지 찾아줘", "최근 오류 고쳐줘", "추천 플러그인 깔아줘", "접속자랑 상태 알려줘"];

/** 콘솔 + AI 한 창: 위는 실시간 콘솔, 아래 한 입력칸에서 명령어 / AI 를 바꿔 가며 쓴다 */
export function Workbench({ s, onStats, startAi }: { s: ServerInfo; onStats?: (x: Partial<LiveStats>) => void; startAi?: boolean }) {
  const mc = s.category === "MINECRAFT";
  const canCmd = s.permissions["console.write"];
  const canAi = s.permissions.ai;
  const [mode, setMode] = useState<Mode>(startAi && canAi ? "ai" : canCmd ? "cmd" : "ai");
  const [text, setText] = useState("");
  const sender = useRef<((c: string) => void) | null>(null);
  const onSender = useCallback((fn: (c: string) => void) => { sender.current = fn; }, []);

  // AI
  const usage = useApi<Usage>(canAi ? "/api/ai/usage" : null);
  const actions = useApi<Action[]>(canAi ? `/api/servers/${s.id}/ai/actions` : null);
  const [chatId, setChatId] = useState<string | undefined>();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [sending, setSending] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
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
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [msgs, sending, aiOpen]);

  const u = usage.data;
  const full = (u?.pct ?? 0) >= 100;
  const pending = (actions.data ?? []).filter((a) => a.status === "PENDING_APPROVAL");

  const runCmd = (c: string) => {
    if (!sender.current) return toast.err(new Error("콘솔에 연결하는 중이에요."));
    sender.current(c);
  };
  const askAi = async (m: string) => {
    setAiOpen(true); setSending(true);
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
  const showAi = canAi && (aiOpen || sending || pending.length > 0) && msgs.length + pending.length > 0;

  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
      {s.permissions["console.read"]
        ? <Console serverId={s.id} canWrite={canCmd} onStats={onStats} hideInput onSender={onSender} height={showAi ? 260 : 380} />
        : <div className="grid h-40 place-items-center text-sm text-muted">콘솔을 볼 권한이 없어요.</div>}

      {/* 버튼으로 명령 실행 */}
      {canCmd && mc && (
        <div className="no-bar flex gap-1.5 overflow-x-auto border-t border-line px-3 py-2.5">
          {MC_BUTTONS.map((b) => (
            <button key={b.label} onClick={() => { const c = typeof b.cmd === "string" ? b.cmd : b.cmd((q) => window.prompt(q)); if (c) runCmd(c); }}
              className="shrink-0 rounded-full border border-line bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-muted transition hover:border-white/30 hover:text-white">{b.label}</button>
          ))}
        </div>
      )}

      {/* AI 대화 (열려 있을 때만) */}
      {showAi && (
        <div className="border-t border-line bg-black/20">
          <div className="flex items-center justify-between px-4 pt-2.5 text-xs text-muted">
            <span className="font-semibold text-accent">AI</span>
            <span className="flex gap-3"><button onClick={() => { setChatId(undefined); setMsgs([]); }} className="hover:text-white">새 대화</button><button onClick={() => setAiOpen(false)} className="hover:text-white">접기</button></span>
          </div>
          <div ref={scroller} className="max-h-72 space-y-3 overflow-y-auto px-4 py-3">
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
        </div>
      )}

      {/* 입력: 명령어 / AI 한 칸 */}
      {(canCmd || canAi) && (
        <div className="border-t border-line bg-black/30 p-2.5">
          {mode === "ai" && !showAi && msgs.length === 0 && (
            <div className="no-bar mb-2 flex gap-1.5 overflow-x-auto">
              {AI_CHIPS.map((c) => <button key={c} onClick={() => void askAi(c)} disabled={sending || full} className="shrink-0 rounded-full bg-accent/10 px-3 py-1.5 text-xs text-accent transition hover:bg-accent/20">{c}</button>)}
            </div>
          )}
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            {canCmd && canAi && (
              <div className="flex shrink-0 rounded-full bg-white/[0.06] p-0.5 text-xs font-semibold">
                {(["cmd", "ai"] as const).map((m) => <button key={m} type="button" onClick={() => { setMode(m); if (m === "ai" && msgs.length) setAiOpen(true); }} className={cx("rounded-full px-3 py-1.5 transition", mode === m ? (m === "ai" ? "bg-accent text-white" : "bg-white text-[#05060a]") : "text-muted hover:text-white")}>{m === "cmd" ? "명령어" : "AI"}</button>)}
              </div>
            )}
            {mode === "cmd" && <span className="font-mono text-sm font-bold text-accent">&gt;</span>}
            <input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" spellCheck={false} maxLength={mode === "cmd" ? 1000 : 4000}
              placeholder={mode === "cmd" ? "명령어 입력 후 Enter (예: say 안녕, op 닉네임)" : full ? `AI 사용량을 다 썼어요. ${resetAt}부터 다시 쓸 수 있어요.` : "AI 에게 부탁하기 (예: 렉 원인 찾아서 고쳐줘)"}
              className={cx("min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-white/25", mode === "cmd" && "font-mono")} />
            {mode === "ai" && u && <span className={cx("hidden shrink-0 text-[11px] tabular-nums sm:inline", full ? "text-bad" : "text-muted")} title={`${u.windowHours}시간 기준 사용량`}>{u.pct}%</span>}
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
