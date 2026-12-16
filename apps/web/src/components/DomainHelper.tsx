"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { Button, cx } from "./ui";

type P = { action: Record<string, unknown>; title: string; detail: string; danger: boolean };
type Card = P & { state: "ask" | "run" | "done" | "skip" | "fail"; error?: string };
type Msg = { role: "user" | "assistant"; content: string; cards?: Card[] };
const IDEAS = ["마인크래프트 서버를 play 주소로 연결해 줘", "구글 워크스페이스 메일 레코드를 넣어 줘", "사이트를 더 안전하게 만들어 줘", "지금 DNS에 문제가 있는지 봐 줘"];

/** 도메인 화면 어디서나 쓰는 AI 도우미. 바꾸는 일은 카드에서 실행을 눌러야 한다 */
export function DomainHelper() {
  const path = usePathname(), zoneId = /^\/domains\/([0-9a-f-]{36})$/.exec(path)?.[1], [open, setOpen] = useState(false), [list, setList] = useState<Msg[]>([]), [text, setText] = useState(""), [busy, setBusy] = useState(false), end = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [list, busy]);
  useEffect(() => { if (!open) return; input.current?.focus(); const f = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[role=dialog],[role=alertdialog],[role=listbox]")) setOpen(false); }; document.addEventListener("keydown", f); return () => document.removeEventListener("keydown", f); }, [open]);
  const send = async (q: string) => {
    const message = q.trim(); if (!message || busy) return; const history = list.map((m) => ({ role: m.role, content: m.content + (m.cards?.length ? `\n[${m.cards.map((c) => `${c.title}: ${{ ask: "대기", run: "실행 중", done: "실행함", skip: "취소함", fail: "실패" }[c.state]}`).join(", ")}]` : "") }));
    setText(""); setList((l) => [...l, { role: "user", content: message }]); setBusy(true);
    try { const r = await api<{ reply: string; actions: P[] }>("/api/domain-ai", { body: { do: "ask", message, history, zoneId } }); setList((l) => [...l, { role: "assistant", content: r.reply, cards: r.actions.map((a) => ({ ...a, state: "ask" })) }]); }
    catch (e) { setList((l) => [...l, { role: "assistant", content: e instanceof Error ? e.message : "답하지 못했어요." }]); } finally { setBusy(false); }
  };
  const mark = (i: number, j: number, p: Partial<Card>) => setList((l) => l.map((m, a) => (a === i ? { ...m, cards: m.cards?.map((c, b) => (b === j ? { ...c, ...p } : c)) } : m)));
  const exec = async (i: number, j: number, c: Card) => {
    mark(i, j, { state: "run" });
    try { await api("/api/domain-ai", { body: { do: "run", action: c.action } }); mark(i, j, { state: "done" }); window.dispatchEvent(new Event("aude:refresh")); } catch (e) { mark(i, j, { state: "fail", error: e instanceof Error ? e.message : "실패했어요." }); }
  };
  const all = async (i: number) => { const cs = list[i]!.cards!; for (let j = 0; j < cs.length; j++) if (cs[j]!.state === "ask") await exec(i, j, cs[j]!); };
  if (!open) return <button onClick={() => setOpen(true)} className={cx("fixed bottom-5 right-5 z-40 items-center gap-2 rounded-full bg-accent px-5 py-3.5 font-bold text-white shadow-[0_12px_40px_-8px_rgba(139,107,255,.9)] transition hover:-translate-y-0.5", path === "/domains/new" ? "hidden lg:flex" : "flex")}><svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true"><path d="M12 2l2.1 6.1L20 10l-5.9 2.1L12 18l-2.1-5.9L4 10l5.9-1.9zM19 15l.9 2.6 2.6.9-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9z" /></svg>AI 도우미</button>;
  return (
    <aside aria-label="AI 도우미" className="pop-in fixed inset-0 z-50 flex flex-col border-line bg-[#0b0c14] sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[min(640px,calc(100vh-6rem))] sm:w-[420px] sm:rounded-3xl sm:border sm:shadow-[0_40px_120px_-20px_rgba(0,0,0,.9)]">
      <header className="flex items-center justify-between border-b border-line px-5 py-4"><h2 className="font-bold">AI 도우미</h2><div className="flex gap-4 text-sm text-muted">{list.length > 0 && <button disabled={busy} className="hover:text-white" onClick={() => setList([])}>새 대화</button>}<button className="hover:text-white" onClick={() => setOpen(false)}>닫기</button></div></header>
      <div aria-live="polite" className="flex-1 space-y-4 overflow-y-auto p-5 text-[15px]">
        {!list.length && <div className="pt-4"><p className="text-lg font-bold">무엇을 도와줄까요?</p><div className="mt-4 space-y-2">{IDEAS.map((x) => <button key={x} onClick={() => void send(x)} className="block w-full rounded-2xl border border-line px-4 py-3 text-left text-sm text-white/80 transition hover:border-accent hover:text-white">{x}</button>)}</div></div>}
        {list.map((m, i) => (
          <div key={i} className={cx("max-w-[90%]", m.role === "user" && "ml-auto")}>
            <div className={cx("w-fit whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 leading-relaxed", m.role === "user" ? "ml-auto bg-accent text-white" : "bg-white/[0.07]")}>{m.content}</div>
            {!!m.cards?.length && <div className="mt-2 space-y-2">
              {m.cards.map((c, j) => (
                <div key={j} className={cx("rounded-2xl border p-4", c.state === "done" ? "border-ok/40" : c.danger ? "border-warn/40" : "border-line")}>
                  <div className="font-bold">{c.title}</div><pre className="mt-1 whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-muted">{c.detail}</pre>
                  {c.state === "ask" ? <div className="mt-3 flex gap-2"><Button size="sm" onClick={() => void exec(i, j, c)}>실행</Button><Button size="sm" variant="ghost" onClick={() => mark(i, j, { state: "skip" })}>취소</Button></div> : <div className={cx("mt-2 text-xs font-semibold", c.state === "done" ? "text-ok" : c.state === "fail" ? "text-bad" : "text-muted")}>{{ run: "실행하고 있어요", done: "실행했어요", skip: "취소했어요", fail: c.error }[c.state]}</div>}
                </div>))}
              {m.cards.filter((c) => c.state === "ask").length > 1 && <Button size="sm" onClick={() => void all(i)}>모두 실행</Button>}
            </div>}
          </div>))}
        {busy && <div role="status" aria-label="생각하는 중" className="flex w-fit gap-1.5 rounded-2xl bg-white/[0.07] px-4 py-4">{[0, 150, 300].map((x) => <i key={x} className="h-2 w-2 animate-bounce rounded-full bg-white/50" style={{ animationDelay: `${x}ms` }} />)}</div>}
        <div ref={end} />
      </div>
      <form className="flex items-end gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <textarea ref={input} rows={1} aria-label="부탁할 일" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} placeholder="도메인으로 할 일을 적어 주세요" className="max-h-32 min-h-[44px] min-w-0 flex-1 resize-none rounded-2xl border border-line bg-white/[0.04] px-4 py-2.5 text-[15px] outline-none [field-sizing:content] focus:border-accent" />
        <Button type="submit" className="!py-3" disabled={busy || !text.trim()}>보내기</Button>
      </form>
    </aside>
  );
}
