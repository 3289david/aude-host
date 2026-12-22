"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useApi, cx, toast } from "@/components/ui";
import { Md } from "./Md";

type Msg = { role: "user" | "assistant"; content: string; done?: string[]; next?: string[] };
type Pending = { tool: string; args: Record<string, unknown>; summary: string };
type Turn = { reply: string; pending?: Pending; used?: string[]; next?: string[] };
type Item = { kind: "server" | "domain"; id: string; name: string };
type Chat = { id: string; title: string; msgs: Msg[]; items: Item[]; at: number };
type Idea = { text: string; attach?: Item[] };

const KEY = "aude_chats", CUR = "aude_chat_cur", MAX = 30;
const DOING: Record<string, string> = { list_servers: "서버 목록", server_status: "상태", recent_logs: "로그", list_domains: "도메인", dns_records: "DNS", power_server: "전원", send_command: "콘솔", create_backup: "백업", add_dns_record: "DNS 추가", delete_dns_record: "DNS 삭제" };
/** AI 가 다음 제안을 주지 않았을 때 쓰는 기본 제안 */
const NEXT: Record<string, string[]> = {
  server_status: ["최근 로그 보여 줘", "다시 시작해 줘"], recent_logs: ["무엇이 문제인지 알려 줘", "다시 시작해 줘"], power_server: ["상태 확인해 줘"],
  send_command: ["최근 로그 보여 줘"], create_backup: ["상태 확인해 줘"], list_servers: ["상태 알려 줘"], dns_records: ["레코드 하나 더해 줘"], add_dns_record: ["DNS 다시 보여 줘"], list_domains: ["DNS 보여 줘"],
  list_plans: ["무료로 만들어 줘", "제일 싼 걸로 해 줘"], search_domain: ["이걸로 사 줘"], account_summary: ["포인트 충전할래", "디스코드 연동할래"], list_orders: ["결제 안 한 주문 취소해 줘"], list_backups: ["제일 최근 걸로 되돌려 줘"], create_free_website: ["파일 올리는 법 알려 줘"], add_domain: ["서버에 이어 줘"], upgrade_server: ["상태 확인해 줘"], renew_server: ["자동 연장 켜 줘"], create_free_server: ["상태 확인해 줘"], order_server: ["상태 확인해 줘"], buy_domain: ["서버에 이어 줘"],
};
const newId = () => Math.random().toString(36).slice(2, 10);
const when = (t: number) => { const d = (Date.now() - t) / 60_000; return d < 1 ? "방금" : d < 60 ? `${Math.floor(d)}분 전` : d < 1440 ? `${Math.floor(d / 60)}시간 전` : `${Math.floor(d / 1440)}일 전`; };

function load(): { chats: Chat[]; cur: string | null } {
  try {
    const chats = (JSON.parse(localStorage.getItem(KEY) ?? "[]") as Chat[]).filter((c) => c?.msgs?.length);
    // 예전 한 개짜리 대화를 옮긴다
    const old = JSON.parse(localStorage.getItem("aude_chat") ?? "null") as { msgs?: Msg[]; items?: Item[] } | null;
    if (old?.msgs?.length) { chats.unshift({ id: newId(), title: old.msgs.find((m) => m.role === "user")?.content.slice(0, 40) ?? "대화", msgs: old.msgs, items: old.items ?? [], at: Date.now() }); localStorage.removeItem("aude_chat"); }
    return { chats, cur: localStorage.getItem(CUR) };
  } catch { return { chats: [], cur: null }; }
}

/** AI 채팅. 서버와 도메인을 여러 개 붙여서 같이 말할 수 있다 (+ 버튼 또는 @). 대화는 이 기기에 30개까지 남는다 */
export function Assistant({ name }: { name?: string } = {}) {
  const servers = useApi<{ id: string; name: string; status?: string }[]>("/api/servers?ws=1");
  const zones = useApi<{ id: string; name: string }[]>("/api/zones?ws=1");
  const all = useMemo<Item[]>(() => [...(servers.data ?? []).map((s) => ({ kind: "server" as const, id: s.id, name: s.name })), ...(zones.data ?? []).map((z) => ({ kind: "domain" as const, id: z.id, name: z.name }))], [servers.data, zones.data]);
  const [chats, setChats] = useState<Chat[]>([]), [cur, setCur] = useState<string>(newId());
  const [pending, setPending] = useState<Pending | null>(null), [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const [pick, setPick] = useState<string | null>(null), [history, setHistory] = useState(false), [ready, setReady] = useState(false);
  const scroller = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { const s = load(); setChats(s.chats); if (s.cur && s.chats.some((c) => c.id === s.cur)) setCur(s.cur); setReady(true); }, []);
  useEffect(() => { if (ready) { localStorage.setItem(KEY, JSON.stringify(chats.slice(0, MAX))); localStorage.setItem(CUR, cur); } }, [chats, cur, ready]);
  const chat = chats.find((c) => c.id === cur) ?? { id: cur, title: "", msgs: [], items: [], at: Date.now() };
  const msgs = chat.msgs, items = chat.items;
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [msgs.length, pending, busy]);
  // 입력창은 쓰는 만큼 늘어난다 (최대 160px)
  useEffect(() => { const el = input.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }, [text]);
  const histRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!history) return;
    const close = (e: MouseEvent) => { if (!histRef.current?.contains(e.target as Node)) setHistory(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [history]);
  const [copied, setCopied] = useState<number | null>(null);
  const copy = (i: number, t: string) => { void navigator.clipboard.writeText(t).then(() => { setCopied(i); setTimeout(() => setCopied(null), 1200); }); };

  /** 지금 대화를 바꾼다 (없으면 만든다). 최근 것이 맨 위 */
  const save = (patch: Partial<Chat>) => setChats((list) => {
    const base = list.find((c) => c.id === cur) ?? chat;
    const next = { ...base, ...patch, at: Date.now() };
    if (!next.title) next.title = next.msgs.find((m) => m.role === "user")?.content.slice(0, 40) ?? "";
    return [next, ...list.filter((c) => c.id !== cur)].slice(0, MAX);
  });
  const setItems = (f: (x: Item[]) => Item[]) => save({ items: f(items).slice(-10) });
  const add = (x: Item) => { setItems((c) => (c.some((y) => y.id === x.id) ? c : [...c, x])); setPick(null); setText((t) => t.replace(/@[^\s@]*$/, "")); input.current?.focus(); };
  const remove = (id: string) => setItems((c) => c.filter((x) => x.id !== id));

  const call = async (body: Record<string, unknown>, next: Msg[], withItems = items) => {
    setBusy(true);
    try {
      const r = await api<Turn>("/api/assistant", { body: { ...body, serverIds: withItems.filter((x) => x.kind === "server").map((x) => x.id), domainIds: withItems.filter((x) => x.kind === "domain").map((x) => x.id) } });
      save({ msgs: [...next, { role: "assistant", content: r.reply, done: r.used, next: r.next }], items: withItems });
      setPending(r.pending ?? null);
    } catch (e) { toast.err(e); save({ msgs: next }); } finally { setBusy(false); input.current?.focus(); }
  };
  const send = (raw?: string, attach?: Item[]) => {
    const m = (raw ?? text).trim();
    if (!m || busy) return;
    const withItems = attach ? [...items, ...attach.filter((a) => !items.some((x) => x.id === a.id))] : items;
    const next: Msg[] = [...msgs, { role: "user", content: m }];
    setText(""); setPick(null); setPending(null); save({ msgs: next, items: withItems });
    void call({ messages: next.map(({ role, content }) => ({ role, content })) }, next, withItems);
  };
  const decide = (yes: boolean) => {
    if (!pending) return;
    const p = pending; setPending(null);
    const next: Msg[] = [...msgs, { role: "user", content: yes ? "예" : "아니오" }];
    if (!yes) { save({ msgs: [...next, { role: "assistant", content: "알겠어요. 하지 않을게요." }] }); return; }
    save({ msgs: next });
    void call({ confirm: p }, next);
  };
  const fresh = () => { setCur(newId()); setPending(null); setHistory(false); setText(""); input.current?.focus(); };
  const open = (id: string) => { setCur(id); setPending(null); setHistory(false); };
  const drop = (id: string) => { setChats((l) => l.filter((c) => c.id !== id)); if (id === cur) fresh(); };

  // 처음 화면의 제안: AI 가 고른 것이 오면 그것을, 그 전에는 가진 것에 맞춘 기본 제안
  const aiIdeas = useApi<{ ideas: { text: string; servers: string[]; domains: string[] }[] }>("/api/assistant/ideas");
  const base: Idea[] = useMemo(() => {
    const s = (servers.data ?? [])[0], z = (zones.data ?? [])[0];
    if (!servers.data) return [];
    if (!s) return [{ text: "무료 마크 서버 만들어 줘" }, { text: "디스코드 봇 서버 만들어 줘" }, { text: "내 계정 상태 알려 줘" }];
    const si: Item = { kind: "server", id: s.id, name: s.name };
    return [
      { text: `'${s.name}' 상태 어때?`, attach: [si] },
      { text: `'${s.name}' 켜 줘`, attach: [si] },
      ...(z ? [{ text: `${z.name} 을 '${s.name}' 에 이어 줘`, attach: [si, { kind: "domain" as const, id: z.id, name: z.name }] }] : [{ text: "최근 로그 보여 줘", attach: [si] }]),
    ];
  }, [servers.data, zones.data]);
  const ideas: Idea[] = aiIdeas.data?.ideas.length
    ? aiIdeas.data.ideas.map((x) => ({ text: x.text, attach: all.filter((i) => x.servers.includes(i.id) || x.domains.includes(i.id)) }))
    : base;
  // 다음 제안: AI 가 고른 것을 먼저, 없으면 방금 한 일에 맞는 기본 제안
  const last = msgs[msgs.length - 1];
  const follow = !busy && !pending && last?.role === "assistant" ? (last.next?.length ? last.next : [...new Set((last.done ?? []).flatMap((d) => NEXT[d] ?? []))]).slice(0, 3) : [];

  // @ 를 치면 그 뒤 글자로 서버 · 도메인을 찾는다
  const at = /(^|\s)@([^\s@]*)$/.exec(text);
  const query = pick ?? (at ? at[2]! : null);
  const choices = query === null ? [] : all.filter((x) => !items.some((y) => y.id === x.id) && x.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8);
  const chip = "rounded-full border border-line px-3 py-1.5 text-xs text-muted transition hover:border-white/30 hover:text-white";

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
      <div className="rounded-3xl border border-white/10 bg-[#101119] shadow-[0_10px_40px_-20px_rgba(0,0,0,.8)] transition focus-within:border-white/25">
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
          <button type="button" title="서버 · 도메인 붙이기 (@)" aria-label="서버 · 도메인 붙이기" onClick={() => setPick(pick === null ? "" : null)} className="mb-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-lg text-muted hover:bg-white/[0.06] hover:text-white">+</button>
          <textarea ref={input} value={text} onChange={(e) => { setText(e.target.value); setPick(null); }} rows={1} maxLength={2000} autoFocus
            onKeyDown={(e) => {
              if (e.key === "Escape") setPick(null);
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (query !== null && choices[0]) add(choices[0]); else send(); }
            }}
            placeholder="무엇이든 말해 주세요" className="max-h-40 min-h-[44px] min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none placeholder:text-white/30 md:text-[15px]" />
          <button onClick={() => send()} disabled={!text.trim() || busy} aria-label="보내기" className="mb-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-base font-bold text-[#05060a] transition hover:scale-105 disabled:opacity-20 disabled:hover:scale-100">↑</button>
        </div>
      </div>
      <p className="mt-1.5 hidden text-center text-[11px] text-white/30 md:block">Enter 보내기 · Shift+Enter 줄 바꾸기 · @ 로 서버 · 도메인 붙이기</p>
    </div>
  );

  // 위 줄: 대화 기록 · 새 대화. 대화가 하나라도 있을 때만
  const top = (chats.length > 0 || msgs.length > 0) && (
    <div ref={histRef} className="relative mb-3 flex shrink-0 items-center justify-between">
      <button type="button" onClick={() => setHistory(!history)} className="rounded-full px-3 py-1.5 text-sm text-muted hover:bg-white/[0.05] hover:text-white">대화 기록 {chats.length > 0 && <span className="text-xs">{chats.length}</span>}</button>
      {msgs.length > 0 && <button type="button" onClick={fresh} className="rounded-full border border-line px-3 py-1.5 text-sm transition hover:border-white/30">+ 새 대화</button>}
      {history && (
        <div className="absolute left-0 top-full z-20 mt-1 max-h-80 w-full max-w-sm overflow-y-auto rounded-2xl border border-line bg-[#0b0c12] py-1 shadow-xl">
          {chats.length ? chats.map((c) => (
            <div key={c.id} className={cx("group flex items-center gap-2 px-3 py-2 hover:bg-white/[0.05]", c.id === cur && "bg-white/[0.04]")}>
              <button type="button" onClick={() => open(c.id)} className="min-w-0 flex-1 text-left"><div className="truncate text-sm">{c.title || "새 대화"}</div><div className="text-[11px] text-muted">{when(c.at)}</div></button>
              <button type="button" aria-label="지우기" onClick={() => drop(c.id)} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted opacity-60 hover:bg-white/10 hover:text-white group-hover:opacity-100">×</button>
            </div>
          )) : <p className="px-4 py-2 text-sm text-muted">아직 대화가 없어요.</p>}
        </div>
      )}
    </div>
  );

  // 화면 높이에 맞춘다: 위 줄 · 본문 여백을 빼고, 휴대폰은 메뉴 줄까지 뺀다
  const frame = "mx-auto flex w-full max-w-3xl flex-col h-[calc(100dvh-12rem)] md:h-[calc(100dvh-9rem)]";
  if (!msgs.length) return (
    <div className={frame}>
      {top}
      <div className="flex min-h-0 flex-1 flex-col justify-center">
        <div className="mx-auto mb-4"><Mark big /></div>
        <h1 className="text-center text-xl font-bold tracking-tight md:text-2xl">{name ? `${name}님, ` : ""}무엇을 해 드릴까요?</h1>
        <div className="mt-5">{box}</div>
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">{ideas.map((q) => <button key={q.text} onClick={() => send(q.text, q.attach)} className={chip}>{q.text}</button>)}</div>
      </div>
    </div>
  );

  return (
    <div className={frame}>
      {top}
      <div ref={scroller} className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain pr-1">
        {msgs.map((m, i) => m.role === "user"
          ? <div key={i} className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap break-words rounded-3xl rounded-br-lg bg-accent/25 px-4 py-2.5 text-[15px] leading-6">{m.content}</div></div>
          : <div key={i} className="group flex gap-3">
              <Mark />
              <div className="min-w-0 flex-1 pt-0.5">
                {m.done?.length ? <div className="mb-1.5 flex flex-wrap gap-1">{[...new Set(m.done)].map((d) => <span key={d} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-muted">✓ {DOING[d] ?? d}</span>)}</div> : null}
                <div className="text-[15px] leading-7 text-white/90"><Md text={m.content} /></div>
                <button type="button" onClick={() => copy(i, m.content)} className="mt-1 text-[11px] text-muted opacity-0 transition hover:text-white group-hover:opacity-100">{copied === i ? "복사했어요" : "복사"}</button>
              </div>
            </div>)}
        {pending && (
          <div className="pop-in ml-10 rounded-2xl border border-accent/40 bg-accent/10 p-4">
            <div className="text-xs font-semibold text-[#c4b5fd]">이렇게 할까요?</div>
            <div className="mt-1 break-words text-[15px] font-semibold">{pending.summary}</div>
            <div className="mt-3 flex gap-2">
              <button onClick={() => decide(true)} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a] transition hover:-translate-y-px">예, 할게요</button>
              <button onClick={() => decide(false)} className="rounded-full border border-line px-4 py-2 text-sm text-muted hover:border-white/30 hover:text-white">아니오</button>
            </div>
          </div>
        )}
        {follow.length > 0 && <div className="ml-10 flex flex-wrap gap-1.5">{follow.map((f) => <button key={f} onClick={() => send(f)} className={chip}>{f}</button>)}</div>}
        {busy && <div className="flex items-center gap-3"><Mark pulse /><span className="text-sm text-muted">생각하는 중…</span></div>}
      </div>
      <div className="mt-3 shrink-0">{box}</div>
    </div>
  );
}

/** AI 표시 */
function Mark({ big, pulse }: { big?: boolean; pulse?: boolean }) {
  return <span className={cx("grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#8b6cff] to-[#5b8cff] font-bold text-white", big ? "h-11 w-11 text-lg" : "h-7 w-7 text-xs", pulse && "animate-pulse")}>✦</span>;
}
