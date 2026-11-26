"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useApi, useAction, cx, toast } from "@/components/ui";
import type { TabProps } from "../types";

type Block = { type: "text"; text: string } | { type: "tool_use"; name: string; input: unknown } | { type: "tool_result"; content: string; is_error?: boolean };
type Msg = { role: "user" | "assistant"; content: string | Block[] };
type Turn = { chatId: string };
type Action = { id: string; tool: string; input: unknown; risk: string; status: string; createdAt: string };
type Usage = { pct: number; resetAt: string | null; windowHours: number };

const DONE: Record<string, string> = { EXECUTED: "실행됨", APPROVED: "실행됨", REJECTED: "취소됨", FAILED: "실패" };

/** 서버 AI: 무료, 단계마다 5시간 동안 쓸 수 있는 횟수만 다름 */
export function Ai({ s }: TabProps) {
  const usage = useApi<Usage>("/api/ai/usage");
  const actions = useApi<Action[]>(`/api/servers/${s.id}/ai/actions`);
  const [chatId, setChatId] = useState<string | undefined>();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const { busy, run } = useAction();
  const scroller = useRef<HTMLDivElement>(null);

  // 마지막 대화를 이어서 보여준다 (자동 세팅으로 시작한 대화 포함)
  useEffect(() => {
    void api<{ id: string }[]>(`/api/servers/${s.id}/ai/chat`).then(async (list) => {
      const last = list[0];
      if (!last) return;
      const c = await api<{ messages: Msg[] }>(`/api/servers/${s.id}/ai/chat?chatId=${last.id}`);
      setChatId(last.id); setMsgs(c.messages);
    }).catch(() => undefined);
  }, [s.id]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [msgs, sending]);

  const u = usage.data;
  const full = (u?.pct ?? 0) >= 100;
  const send = async (raw?: string) => {
    const m = (raw ?? text).trim();
    if (!m || sending) return;
    setText(""); setSending(true);
    setMsgs((v) => [...v, { role: "user", content: m }]);
    try {
      const r = await api<Turn>(`/api/servers/${s.id}/ai/chat`, { body: { message: m, chatId } });
      setChatId(r.chatId);
      const full = await api<{ messages: Msg[] }>(`/api/servers/${s.id}/ai/chat?chatId=${r.chatId}`);
      setMsgs(full.messages);
    } catch (e) { toast.err(e); setMsgs((v) => v.slice(0, -1)); setText(m); }
    finally { setSending(false); void usage.reload(); void actions.reload(); }
  };

  const pending = (actions.data ?? []).filter((a) => a.status === "PENDING_APPROVAL");
  const decide = (a: Action, approve: boolean) => run(a.id, async () => { await api(`/api/servers/${s.id}/ai/actions/${a.id}`, { body: { approve } }); await actions.reload(); }, approve ? "실행했어요." : "취소했어요.");

  const done = (actions.data ?? []).filter((a) => a.status !== "PENDING_APPROVAL");
  const resetAt = u?.resetAt ? new Date(u.resetAt).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) : "";
  const when = (d: string) => new Date(d).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    /* 채팅창 하나 안에: 위 막대 · 대화(또는 작업 기록) · 확인할 작업 · 입력 */
    <div className="flex h-[max(560px,calc(100vh-17rem))] w-full flex-col overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        {/* Claude 처럼: 5시간 사용량 막대 */}
        <div className="w-full max-w-xs" title={resetAt ? `${resetAt}에 여유가 생겨요` : ""}>
          <div className="flex items-baseline justify-between text-xs"><span className="text-muted">사용량</span><span className={cx("font-semibold tabular-nums", full ? "text-bad" : (u?.pct ?? 0) >= 80 ? "text-warn" : "text-white")}>{u ? `${u.pct}%` : "-"}</span></div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className={cx("h-full rounded-full transition-all", full ? "bg-bad" : (u?.pct ?? 0) >= 80 ? "bg-warn" : "bg-gradient-to-r from-accent to-[#c4b2ff]")} style={{ width: `${u?.pct ?? 0}%` }} /></div>
          <div className="mt-1 text-[11px] text-muted">{u ? (resetAt && (u.pct > 0) ? `${u.windowHours}시간 기준 · ${resetAt}부터 줄어요` : `${u.windowHours}시간 기준`) : ""}</div>
        </div>
        <div className="flex items-center gap-2 text-sm">
          {msgs.length > 0 && <button onClick={() => { setChatId(undefined); setMsgs([]); }} className="rounded-full px-3 py-1.5 text-muted transition hover:text-white">새 대화</button>}
        </div>
      </div>

      <div ref={scroller} className="flex-1 space-y-4 overflow-y-auto p-5">
        {msgs.length === 0 && !sending ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center py-6">
            <div className="text-center">
              <div className="text-3xl font-extrabold">무엇을 해 드릴까요?</div>
              <p className="mt-2 text-muted">상태 확인, 오류 찾기, 설정 바꾸기, 플러그인 설치까지 해 드려요.</p>
            </div>
            {/* 지금까지 AI 가 한 작업 */}
            {done.length > 0 && (
              <div className="mt-10">
                <div className="mb-2 text-sm font-semibold text-muted">AI 가 한 작업</div>
                <div className="divide-y divide-line rounded-2xl border border-line bg-white/[0.02]">
                  {done.slice(0, 8).map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                      <span className="min-w-0 truncate font-mono text-xs" title={JSON.stringify(a.input)}>{a.tool}</span>
                      <span className={cx("shrink-0 text-xs", a.status === "FAILED" ? "text-bad" : a.status === "REJECTED" ? "text-muted" : "text-ok")}>{DONE[a.status] ?? a.status} · {when(a.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {msgs.map((m, i) => typeof m.content === "string"
              ? <Bubble key={i} me={m.role === "user"}>{m.content}</Bubble>
              : m.content.map((b, j) => b.type === "text" ? (b.text.trim() ? <Bubble key={`${i}-${j}`} me={m.role === "user"}>{b.text}</Bubble> : null)
                : b.type === "tool_use" ? <div key={`${i}-${j}`} className="flex items-center gap-2 pl-10 text-xs text-muted"><span className="h-1.5 w-1.5 rounded-full bg-accent" />작업: <span className="font-mono">{b.name}</span></div>
                : <details key={`${i}-${j}`} className="pl-10 text-xs text-muted"><summary className={cx("cursor-pointer", b.is_error && "text-bad")}>{b.is_error ? "작업 실패 · 자세히" : "작업 결과 · 자세히"}</summary><pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-black/40 p-3">{String(b.content).slice(0, 4000)}</pre></details>))}
            {sending && <div className="flex items-center gap-2.5"><Avatar /><span className="inline-flex gap-1 rounded-3xl bg-white/[0.06] px-4 py-3.5"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60 [animation-delay:120ms]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60 [animation-delay:240ms]" /></span></div>}
            {/* 위험한 작업은 직접 눌러야 실행 */}
            {pending.map((a) => (
              <div key={a.id} className="ml-10 flex flex-wrap items-center gap-3 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1"><span className="block text-xs font-bold text-warn">확인이 필요해요</span><span className="block truncate font-mono" title={JSON.stringify(a.input)}>{a.tool}</span></span>
                <button disabled={busy === a.id} onClick={() => void decide(a, true)} className="rounded-full bg-white px-4 py-1.5 font-bold text-[#05060a]">실행</button>
                <button disabled={busy === a.id} onClick={() => void decide(a, false)} className="rounded-full px-3 py-1.5 text-muted hover:text-white">취소</button>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="border-t border-line p-3">
        <div className="flex items-end gap-2 rounded-2xl bg-white/[0.04] p-1.5 pl-4 focus-within:ring-2 focus-within:ring-accent/40">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={4000}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
            placeholder={full ? `사용량을 다 썼어요. ${resetAt}부터 다시 쓸 수 있어요.` : "AI 에게 부탁하기"}
            className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-base outline-none placeholder:text-white/30" />
          <button onClick={() => void send()} disabled={!text.trim() || sending || full} aria-label="보내기"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-xl font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-30">↑</button>
        </div>
      </div>
    </div>
  );
}

function Avatar() {
  return <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/20 text-[11px] font-extrabold text-accent">AI</span>;
}

function Bubble({ me, children }: { me: boolean; children: React.ReactNode }) {
  if (me) return <div className="flex justify-end"><div className="max-w-[80%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-accent px-4 py-2.5 text-[15px] text-white">{children}</div></div>;
  return <div className="flex items-start gap-2.5"><Avatar /><div className="max-w-[80%] whitespace-pre-wrap rounded-3xl rounded-tl-lg bg-white/[0.06] px-4 py-2.5 text-[15px] leading-7">{children}</div></div>;
}
