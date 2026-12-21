"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useApi, cx, toast } from "@/components/ui";

type Msg = { role: "user" | "assistant"; content: string; done?: string[] };
type Pending = { tool: string; args: Record<string, unknown>; summary: string };
type Turn = { reply: string; pending?: Pending; used?: string[] };
type Item = { kind: "server" | "domain"; id: string; name: string };

export const CHAT_KEY = "aude_chat";
const IDEAS = ["서버 상태 어때?", "서버 켜 줘", "도메인을 서버에 이어 줘"];
const DOING: Record<string, string> = { list_servers: "서버 목록", server_status: "상태", recent_logs: "로그", list_domains: "도메인", dns_records: "DNS", power_server: "전원", send_command: "콘솔", create_backup: "백업", add_dns_record: "DNS 추가", delete_dns_record: "DNS 삭제" };

/**
 * AI 채팅. 서버와 도메인을 여러 개 붙여서 같이 말할 수 있다 (+ 버튼 또는 @ 입력).
 * page: 워크스페이스 홈 전체 화면 · panel: 어느 화면에서나 여는 옆 창. 대화는 둘이 같다.
 */
export function Assistant({ name, variant = "page", attach }: { name?: string; variant?: "page" | "panel"; /** 열 때 붙일 것 (지금 보는 서버 · 도메인) */ attach?: { kind: "server" | "domain"; id: string } | null }) {
  const servers = useApi<{ id: string; name: string }[]>("/api/servers?ws=1");
  const zones = useApi<{ id: string; name: string }[]>("/api/zones?ws=1");
  const all = useMemo<Item[]>(() => [...(servers.data ?? []).map((s) => ({ kind: "server" as const, id: s.id, name: s.name })), ...(zones.data ?? []).map((z) => ({ kind: "domain" as const, id: z.id, name: z.name }))], [servers.data, zones.data]);
  const [msgs, setMsgs] = useState<Msg[]>([]), [pending, setPending] = useState<Pending | null>(null);
  const [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const [items, setItems] = useState<Item[]>([]), [pick, setPick] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(CHAT_KEY) ?? "null"); if (s?.msgs) { setMsgs(s.msgs); setItems(s.items ?? []); } } catch { /* 처음 */ } }, []);
  useEffect(() => { localStorage.setItem(CHAT_KEY, JSON.stringify({ msgs: msgs.slice(-40), items })); }, [msgs, items]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [msgs.length, pending, busy]);
  // 지금 보는 서버 · 도메인은 저절로 붙인다
  useEffect(() => {
    if (!attach) return;
    const hit = all.find((x) => x.kind === attach.kind && x.id === attach.id);
    if (hit) setItems((cur) => (cur.some((x) => x.id === hit.id) ? cur : [...cur, hit].slice(-10)));
  }, [attach, all]);

  const add = (x: Item) => { setItems((cur) => (cur.some((y) => y.id === x.id) ? cur : [...cur, x].slice(-10))); setPick(null); setText((t) => t.replace(/@[^\s@]*$/, "")); input.current?.focus(); };
  const remove = (id: string) => setItems((cur) => cur.filter((x) => x.id !== id));
  const call = async (body: Record<string, unknown>, next: Msg[]) => {
    setBusy(true);
    try {
      const r = await api<Turn>("/api/assistant", { body: { ...body, serverIds: items.filter((x) => x.kind === "server").map((x) => x.id), domainIds: items.filter((x) => x.kind === "domain").map((x) => x.id) } });
      setMsgs([...next, { role: "assistant", content: r.reply, done: r.used }]);
      setPending(r.pending ?? null);
    } catch (e) { toast.err(e); setMsgs(next); } finally { setBusy(false); input.current?.focus(); }
  };
  const send = (raw?: string) => {
    const m = (raw ?? text).trim();
    if (!m || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: m }];
    setText(""); setPick(null); setPending(null); setMsgs(next);
    void call({ messages: next.map(({ role, content }) => ({ role, content })) }, next);
  };
  const decide = (yes: boolean) => {
    if (!pending) return;
    const p = pending; setPending(null);
    const next: Msg[] = [...msgs, { role: "user", content: yes ? "예" : "아니오" }];
    if (!yes) { setMsgs([...next, { role: "assistant", content: "알겠어요. 하지 않을게요." }]); return; }
    setMsgs(next);
    void call({ confirm: p }, next);
  };
  const reset = () => { setMsgs([]); setPending(null); localStorage.removeItem(CHAT_KEY); };

  // @ 를 치면 그 뒤 글자로 서버 · 도메인을 찾는다
  const at = /(^|\s)@([^\s@]*)$/.exec(text);
  const query = pick ?? (at ? at[2]! : null);
  const choices = query === null ? [] : all.filter((x) => !items.some((y) => y.id === x.id) && x.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8);
  const chip = "rounded-full px-2.5 py-1 text-xs text-muted transition hover:bg-white/[0.06] hover:text-white";
  const panel = variant === "panel";

  const box = (
    <div className="relative">
      {query !== null && (
        <div className="absolute bottom-full left-0 z-10 mb-2 max-h-64 w-full max-w-sm overflow-y-auto rounded-2xl border border-line bg-[#0b0c12] py-1 shadow-xl">
          {choices.length ? choices.map((x) => (
            <button key={x.id} type="button" onClick={() => add(x)} className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-white/[0.06]">
              <span className="w-10 shrink-0 text-[11px] text-muted">{x.kind === "server" ? "서버" : "도메인"}</span><span className="truncate">{x.name}</span>
            </button>
          )) : <p className="px-4 py-2 text-sm text-muted">{all.length ? "찾는 것이 없어요." : "아직 서버나 도메인이 없어요."}</p>}
        </div>
      )}
      <div className="rounded-2xl border border-line bg-white/[0.03] focus-within:border-white/30">
        {items.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-3 pt-2.5">
            {items.map((x) => (
              <span key={x.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/[0.07] py-0.5 pl-2.5 pr-1 text-xs">
                <span className="text-muted">{x.kind === "server" ? "서버" : "도메인"}</span><span className="truncate">{x.name}</span>
                <button type="button" aria-label={`${x.name} 빼기`} onClick={() => remove(x.id)} className="grid h-5 w-5 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-white">×</button>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-end gap-1.5 px-2 py-1">
          <button type="button" aria-label="서버 · 도메인 붙이기" onClick={() => setPick(pick === null ? "" : null)} className="mb-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-lg text-muted hover:bg-white/[0.06] hover:text-white">+</button>
          <textarea ref={input} value={text} onChange={(e) => { setText(e.target.value); setPick(null); }} rows={1} maxLength={2000} autoFocus={!panel}
            onKeyDown={(e) => {
              if (e.key === "Escape") setPick(null);
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (query !== null && choices[0]) add(choices[0]); else send(); }
            }}
            placeholder="무엇이든 말해 주세요" className="max-h-40 min-h-[44px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base outline-none placeholder:text-white/30 md:text-[15px]" />
          <button onClick={() => send()} disabled={!text.trim() || busy} aria-label="보내기" className="mb-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-base font-bold text-[#05060a] disabled:opacity-20">↑</button>
        </div>
      </div>
    </div>
  );

  // page: 화면 높이에 맞춘다 (위 줄 · 본문 여백 · 휴대폰은 메뉴 줄까지 뺀다). panel: 옆 창 전체
  const frame = panel ? "flex h-full w-full flex-col" : "mx-auto flex w-full max-w-2xl flex-col h-[calc(100dvh-10rem)] md:h-[calc(100dvh-8.5rem)]";
  if (!msgs.length) return (
    <div className={cx(frame, "justify-center")}>
      <h1 className={cx("text-center font-bold tracking-tight", panel ? "text-lg" : "text-xl md:text-2xl")}>{name ? `${name}님, ` : ""}무엇을 해 드릴까요?</h1>
      <div className="mt-5">{box}</div>
      <div className="mt-3 flex flex-wrap justify-center gap-1">{IDEAS.map((q) => <button key={q} onClick={() => send(q)} className={chip}>{q}</button>)}</div>
    </div>
  );

  return (
    <div className={frame}>
      <div ref={scroller} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain pr-1">
        {msgs.map((m, i) => m.role === "user"
          ? <div key={i} className="flex justify-end"><div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl bg-white/[0.08] px-4 py-2 text-[15px]">{m.content}</div></div>
          : <div key={i} className="max-w-full">
              {m.done?.length ? <div className="mb-1 text-[11px] text-muted">{[...new Set(m.done)].map((d) => DOING[d] ?? d).join(" · ")} 확인함</div> : null}
              <div className="whitespace-pre-wrap break-words text-[15px] leading-7">{m.content}</div>
            </div>)}
        {pending && (
          <div className="pop-in flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3">
            <span className="min-w-0 flex-1 break-words text-sm">{pending.summary}</span>
            <button onClick={() => decide(true)} className="rounded-full bg-white px-4 py-1.5 text-sm font-bold text-[#05060a]">예</button>
            <button onClick={() => decide(false)} className="rounded-full px-3 py-1.5 text-sm text-muted hover:text-white">아니오</button>
          </div>
        )}
        {busy && <div className="inline-flex gap-1 py-2"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/50" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/50 [animation-delay:120ms]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/50 [animation-delay:240ms]" /></div>}
      </div>
      <div className="mt-3 shrink-0">{box}</div>
      <button onClick={reset} className="mt-1.5 shrink-0 self-center text-xs text-muted hover:text-white">새 대화</button>
    </div>
  );
}
