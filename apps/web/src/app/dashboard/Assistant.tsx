"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Select, useApi, cx, toast } from "@/components/ui";

type Msg = { role: "user" | "assistant"; content: string; done?: string[] };
type Pending = { tool: string; args: Record<string, unknown>; summary: string };
type Turn = { reply: string; pending?: Pending; used?: string[] };
type Srv = { id: string; name: string };
type Zone = { id: string; name: string };

const KEY = "aude_chat";
const IDEAS = ["서버 켜 줘", "서버 상태 어때?", "최근 로그 보여 줘", "백업 하나 만들어 줘", "도메인 DNS 보여 줘"];
const DOING: Record<string, string> = { list_servers: "서버 목록 확인", server_status: "상태 확인", recent_logs: "로그 확인", list_domains: "도메인 확인", dns_records: "DNS 확인", power_server: "전원", send_command: "콘솔", create_backup: "백업", add_dns_record: "DNS 추가", delete_dns_record: "DNS 삭제" };

/** 대시보드 첫 화면: 말하면 AI 가 서버와 도메인을 대신 다뤄 준다 */
export function Assistant({ name }: { name: string }) {
  const servers = useApi<Srv[]>("/api/servers?ws=1");
  const zones = useApi<Zone[]>("/api/zones?ws=1");
  const [msgs, setMsgs] = useState<Msg[]>([]), [pending, setPending] = useState<Pending | null>(null);
  const [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const [serverId, setServerId] = useState(""), [domainId, setDomainId] = useState("");
  const scroller = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (s?.msgs) { setMsgs(s.msgs); setServerId(s.serverId ?? ""); setDomainId(s.domainId ?? ""); } } catch { /* 처음 */ } }, []);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify({ msgs: msgs.slice(-40), serverId, domainId })); }, [msgs, serverId, domainId]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [msgs.length, pending, busy]);

  const ask = async (body: Record<string, unknown>, next: Msg[]) => {
    setBusy(true);
    try {
      const r = await api<Turn>("/api/assistant", { body: { ...body, serverId: serverId || null, domainId: domainId || null } });
      setMsgs([...next, { role: "assistant", content: r.reply, done: r.used }]);
      setPending(r.pending ?? null);
    } catch (e) { toast.err(e); setMsgs(next); } finally { setBusy(false); input.current?.focus(); }
  };
  const send = (raw?: string) => {
    const m = (raw ?? text).trim();
    if (!m || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: m }];
    setText(""); setPending(null); setMsgs(next);
    void ask({ messages: next.map(({ role, content }) => ({ role, content })) }, next);
  };
  const decide = (yes: boolean) => {
    if (!pending) return;
    const p = pending; setPending(null);
    const next: Msg[] = [...msgs, { role: "user", content: yes ? "예" : "아니오" }];
    if (!yes) { setMsgs([...next, { role: "assistant", content: "알겠어요. 하지 않을게요." }]); return; }
    setMsgs(next);
    void ask({ confirm: p }, next);
  };
  const reset = () => { setMsgs([]); setPending(null); localStorage.removeItem(KEY); };

  const pickers = (
    <div className="flex flex-wrap items-center gap-2 px-2 pb-1">
      <Select aria-label="서버" className="!w-auto !rounded-full !py-1.5 !text-xs" value={serverId} onChange={(e) => setServerId(e.target.value)}>
        <option value="">서버: 고르지 않음</option>
        {(servers.data ?? []).map((s) => <option key={s.id} value={s.id}>서버: {s.name}</option>)}
      </Select>
      <Select aria-label="도메인" className="!w-auto !rounded-full !py-1.5 !text-xs" value={domainId} onChange={(e) => setDomainId(e.target.value)}>
        <option value="">도메인: 고르지 않음</option>
        {(zones.data ?? []).map((z) => <option key={z.id} value={z.id}>도메인: {z.name}</option>)}
      </Select>
    </div>
  );
  const box = (
    <div className="rounded-3xl border border-white/15 bg-white/[0.04] p-2 shadow-[0_30px_90px_-30px_rgba(139,107,255,.5)] focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/20">
      <div className="flex items-end gap-2 pl-3">
        <textarea ref={input} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} autoFocus
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
          placeholder="하고 싶은 일을 말해 주세요" className="max-h-40 min-h-[48px] flex-1 resize-none bg-transparent py-3 text-base outline-none placeholder:text-white/30" />
        <button onClick={() => send()} disabled={!text.trim() || busy} aria-label="보내기" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-xl font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-30">↑</button>
      </div>
      {pickers}
    </div>
  );

  if (!msgs.length) return (
    <div className="mx-auto flex min-h-[62vh] max-w-2xl flex-col justify-center">
      <h1 className="text-center text-3xl font-extrabold tracking-tight md:text-4xl">{name}님, 무엇을 해 드릴까요?</h1>
      <div className="mt-8">{box}</div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {IDEAS.map((q) => <button key={q} onClick={() => send(q)} className="rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:border-accent hover:text-white">{q}</button>)}
      </div>
    </div>
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col">
      <div className="mb-2 flex justify-end"><button onClick={reset} className="rounded-full px-3 py-1.5 text-sm text-muted hover:text-white">새 대화</button></div>
      <div ref={scroller} className="h-[min(62vh,640px)] space-y-4 overflow-y-auto pr-1">
        {msgs.map((m, i) => m.role === "user"
          ? <div key={i} className="flex justify-end"><div className="max-w-[80%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-accent px-4 py-2.5 text-[15px] text-white">{m.content}</div></div>
          : <div key={i} className="flex items-start gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-512.png" alt="" className="mt-0.5 h-8 w-8 shrink-0 rounded-full bg-accent/15 p-1" />
              <div className="min-w-0 max-w-[85%]">
                {m.done?.length ? <div className="mb-1 flex flex-wrap gap-1">{[...new Set(m.done)].map((d) => <span key={d} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-muted">✓ {DOING[d] ?? d}</span>)}</div> : null}
                <div className="whitespace-pre-wrap rounded-3xl rounded-tl-lg bg-white/[0.06] px-4 py-2.5 text-[15px] leading-7">{m.content}</div>
              </div>
            </div>)}
        {pending && (
          <div className="pop-in ml-10 max-w-md rounded-2xl border border-accent/40 bg-accent/10 p-4">
            <div className="text-sm font-semibold">{pending.summary}</div>
            <div className="mt-3 flex gap-2">
              <button onClick={() => decide(true)} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a]">예</button>
              <button onClick={() => decide(false)} className="rounded-full border border-line px-5 py-2 text-sm text-muted hover:text-white">아니오</button>
            </div>
          </div>
        )}
        {busy && <div className="ml-10 inline-flex gap-1 py-2"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60 [animation-delay:120ms]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60 [animation-delay:240ms]" /></div>}
      </div>
      <div className={cx("mt-4", busy && "opacity-90")}>{box}</div>
    </div>
  );
}
