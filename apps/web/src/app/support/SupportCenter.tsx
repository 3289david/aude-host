"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, dt } from "@/lib/api";
import { StatusBadge, useApi, cx, toast, ask } from "@/components/ui";
import { COMPANY } from "@/lib/company";
import { FaqItem } from "@/components/HelpSearch";
import { FAQ, DOCS, DOC_CATS } from "@/lib/help";

type Role = "user" | "ai" | "staff";
type Msg = { id: string; role: Role; body: string; author: string; createdAt: string };
type Chat = { id: string | null; mode: "AI" | "HUMAN"; status: string; messages: Msg[] };
type Ticket = { id: string; subject: string; status: string; updatedAt: string };

const QUICK = ["무료 서버는 어떻게 만들어요?", "서버 가격이 궁금해요", "포인트 충전 방법", "서버가 안 켜져요"];

export function SupportCenter({ loggedIn }: { loggedIn: boolean }) {
  return (
    <div className="mx-auto max-w-3xl">
      {loggedIn ? <ChatBox /> : (
        <div className="py-16 text-center">
          <h1 className="fp-h font-extrabold tracking-tight"><span className="text-grad">무엇이든</span><br /><span className="text-grad-accent">물어보세요.</span></h1>
          <Link href="/login?next=/support" className="mt-10 inline-block rounded-full bg-white px-7 py-3 font-bold text-[#05060a] transition hover:-translate-y-px">로그인하고 상담하기</Link>
        </div>
      )}
      <Help />
      <Contacts />
      {loggedIn && <PastTickets />}
    </div>
  );
}

/** SSE 응답을 읽어 delta 마다 콜백 */
async function streamSend(message: string, onDelta: (t: string) => void): Promise<Chat> {
  const res = await fetch("/api/support/chat/stream", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }) });
  if (!res.ok || !res.body) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw Object.assign(new Error(j.error ?? `요청 실패 (${res.status})`), { status: res.status });
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "", final: Chat | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const ev = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (!ev || data == null) continue;
      const j = JSON.parse(data);
      if (ev === "delta") onDelta(j.text);
      else if (ev === "done") final = j;
      else if (ev === "error") throw new Error(j.error);
    }
  }
  if (!final) throw new Error("답을 받지 못했어요.");
  return final;
}

function ChatBox() {
  const [chat, setChat] = useState<Chat | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<{ q: string; a: string } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { void api<Chat>("/api/support/chat").then(setChat).catch(toast.err); }, []);
  // 상담원 연결 중이면 새 답변을 4초마다 확인
  useEffect(() => {
    if (chat?.mode !== "HUMAN") return;
    const id = setInterval(() => { void api<Chat>("/api/support/chat").then(setChat).catch(() => undefined); }, 4000);
    return () => clearInterval(id);
  }, [chat?.mode]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [chat?.messages.length, pending?.a]);

  const human = chat?.mode === "HUMAN";
  const msgs = chat?.messages ?? [];
  const empty = !!chat && msgs.length === 0 && !pending;

  const send = async (raw?: string) => {
    const m = (raw ?? text).trim();
    if (!m || sending) return;
    setText(""); setSending(true); setPending({ q: m, a: "" });
    try { setChat(await streamSend(m, (d) => setPending((p) => (p ? { ...p, a: p.a + d } : p)))); }
    catch (e) { toast.err(e); setText(m); }
    finally { setSending(false); setPending(null); input.current?.focus(); }
  };
  const act = async (action: "human" | "close") => {
    setSending(true);
    try { setChat(await api<Chat>("/api/support/chat", { body: { action } })); } catch (e) { toast.err(e); } finally { setSending(false); }
  };

  const box = (
    <div className="flex items-end gap-2 rounded-3xl border border-white/15 bg-white/[0.04] p-2 pl-5 shadow-[0_30px_90px_-30px_rgba(139,107,255,.55)] focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/25">
      <textarea ref={input} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} autoFocus
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
        placeholder={human ? "상담원에게 메시지 보내기" : "궁금한 걸 적어 주세요"}
        className="max-h-40 min-h-[48px] flex-1 resize-none bg-transparent py-3 text-base outline-none placeholder:text-white/30" />
      <button onClick={() => void send()} disabled={!text.trim() || sending} aria-label="보내기"
        className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white text-xl font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-30">↑</button>
    </div>
  );

  // 첫 화면: 큰 질문 + 입력창 + 예시 질문
  if (!chat || empty) return (
    <div className="flex min-h-[60vh] flex-col justify-center py-10 text-center">
      <h1 className="fp-h font-extrabold tracking-tight"><span className="text-grad">무엇이든</span><br /><span className="text-grad-accent">물어보세요.</span></h1>
      <div className="mx-auto mt-10 w-full max-w-2xl text-left">{box}</div>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {QUICK.map((q) => <button key={q} disabled={!chat} onClick={() => void send(q)} className="rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:border-accent hover:text-white">{q}</button>)}
      </div>
    </div>
  );

  return (
    <div className="pt-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {human && <><i className="h-2.5 w-2.5 animate-pulse rounded-full bg-ok" /><span className="font-bold">상담원 연결됨</span></>}
        </div>
        <div className="flex gap-2 text-sm">
          {!human && <button disabled={sending} onClick={() => void act("human")} className="rounded-full border border-line px-4 py-1.5 text-muted transition hover:border-ok hover:text-ok">사람과 이야기하기</button>}
          <button disabled={sending} onClick={async () => { if (await ask.confirm("상담을 끝낼까요?")) void act("close"); }} className="rounded-full px-3 py-1.5 text-muted transition hover:text-white">끝내기</button>
        </div>
      </div>

      <div ref={scroller} className="h-[min(58vh,560px)] space-y-4 overflow-y-auto rounded-3xl border border-line bg-white/[0.02] p-5">
        {msgs.map((m) => <Bubble key={m.id} role={m.role} body={m.body} />)}
        {pending && <Bubble role="user" body={pending.q} />}
        {pending && !human && <Bubble role="ai" body={pending.a} typing />}
      </div>
      <div className="mt-4">{box}</div>
    </div>
  );
}

function Bubble({ role, body, typing }: { role: Role; body: string; typing?: boolean }) {
  if (role === "user") return <div className="flex justify-end"><div className="max-w-[80%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-accent px-4 py-2.5 text-[15px] text-white">{body}</div></div>;
  const staff = role === "staff";
  return (
    <div className="flex items-start gap-2.5">
      {staff ? <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ok/20 text-[11px] font-extrabold text-ok">상담</span>
        /* eslint-disable-next-line @next/next/no-img-element */
        : <img loading="lazy" decoding="async" src="/logo-512.png" alt="오드 도우미" className="mt-0.5 h-8 w-8 shrink-0 rounded-full bg-accent/15 p-1" />}
      <div className={cx("max-w-[80%] whitespace-pre-wrap rounded-3xl rounded-tl-lg px-4 py-2.5 text-[15px] leading-7", staff ? "border border-ok/30 bg-ok/10" : "bg-white/[0.06]")}>
        {body || (typing && <span className="inline-flex gap-1 py-2"><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60 [animation-delay:120ms]" /><i className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60 [animation-delay:240ms]" /></span>)}
        {typing && body && <span className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 animate-pulse bg-white/70" />}
      </div>
    </div>
  );
}

/** 다른 연락 방법: 한 줄 */
// 많이 묻는 것 · 많이 보는 가이드 (FAQ · 가이드는 audest.kr 에 있어서 a 로 연다)
const TOP_FAQ = ["start", "price", "minecraft", "trouble", "included"].map((id) => FAQ.find((g) => g.id === id)!.items[0]!);
const TOP_DOCS = ["free-server", "plugins", "discord-bot", "backups", "files", "ai"].map((s) => DOCS.find((d) => d.slug === s)!);

function Help() {
  return (
    <div className="mt-12 space-y-8">
      <div className="grid grid-cols-2 gap-3">
        <a href="/faq" target="_blank" className="group rounded-2xl border border-line bg-white/[0.04] px-5 py-5 transition hover:-translate-y-0.5 hover:border-accent/60">
          <div className="text-xs font-semibold text-muted">{FAQ.reduce((n, g) => n + g.items.length, 0)}개 질문</div>
          <div className="mt-1 text-lg font-extrabold">자주 묻는 질문 <span className="inline-block transition group-hover:translate-x-1">→</span></div>
        </a>
        <a href="/docs" target="_blank" className="group rounded-2xl border border-line bg-white/[0.04] px-5 py-5 transition hover:-translate-y-0.5 hover:border-accent/60">
          <div className="text-xs font-semibold text-muted">{DOCS.length}개 가이드</div>
          <div className="mt-1 text-lg font-extrabold">사용 가이드 <span className="inline-block transition group-hover:translate-x-1">→</span></div>
        </a>
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between text-sm"><span className="font-bold text-muted">많이 묻는 질문</span><a href="/faq" target="_blank" className="text-muted hover:text-white">전체 보기</a></div>
        <div className="overflow-hidden rounded-2xl border border-line bg-white/[0.03]">{TOP_FAQ.map((i) => <FaqItem key={i.q} q={i.q} a={i.a} />)}</div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between text-sm"><span className="font-bold text-muted">많이 보는 가이드</span><a href="/docs" target="_blank" className="text-muted hover:text-white">전체 보기</a></div>
        <div className="grid gap-2 sm:grid-cols-2">
          {TOP_DOCS.map((d) => (
            <a key={d.slug} href={`/docs/${d.slug}`} className="group flex items-center gap-3 rounded-xl border border-line bg-white/[0.03] p-2.5 pr-4 transition hover:border-accent/60">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img loading="lazy" decoding="async" src={DOC_CATS.find((c) => c.id === d.cat)!.img} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{d.title}</span><span className="block truncate text-xs text-muted">{d.desc}</span></span>
              <span className="text-muted transition group-hover:translate-x-1">→</span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}

function Contacts() {
  return (
    <div className="mt-10 grid gap-3 sm:grid-cols-3">
      <a href={`sms:${COMPANY.sms}`} className="group rounded-2xl border border-line bg-white/[0.04] px-5 py-4 transition hover:-translate-y-0.5 hover:border-accent/60">
        <div className="text-xs font-semibold tracking-wider text-muted">문자 상담</div>
        <div className="mt-1 text-lg font-extrabold tabular-nums group-hover:text-accent">{COMPANY.sms}</div>
      </a>
      <div className="rounded-2xl border border-line bg-white/[0.04] px-5 py-4">
        <div className="text-xs font-semibold tracking-wider text-muted">팩스</div>
        <div className="mt-1 text-lg font-extrabold tabular-nums">{COMPANY.fax}</div>
      </div>
      <a href={COMPANY.discord} target="_blank" rel="noopener noreferrer" className="group rounded-2xl border border-[#5865F2]/50 bg-[#5865F2]/15 px-5 py-4 transition hover:-translate-y-0.5 hover:border-[#5865F2] hover:bg-[#5865F2]/25">
        <div className="text-xs font-semibold tracking-wider text-[#aab3ff]">커뮤니티</div>
        <div className="mt-1 flex items-center gap-1.5 text-lg font-extrabold">디스코드 참여 <span className="transition group-hover:translate-x-1">→</span></div>
      </a>
    </div>
  );
}

function PastTickets() {
  const list = useApi<Ticket[]>("/api/tickets");
  const done = (list.data ?? []).filter((t) => t.status === "CLOSED" || !t.subject.startsWith("실시간 상담"));
  if (done.length === 0) return null;
  return (
    <div className="mt-12">
      <div className="mb-2 text-sm font-bold text-muted">지난 상담</div>
      <div className="divide-y divide-line rounded-2xl border border-line">
        {done.slice(0, 8).map((t) => (
          <Link key={t.id} href={`/support/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm transition hover:bg-white/[0.03]">
            <span className="truncate">{t.subject}</span><span className="flex shrink-0 items-center gap-3"><StatusBadge s={t.status} /><span className="hidden text-xs text-muted sm:inline">{dt(t.updatedAt)}</span></span>
          </Link>
        ))}
      </div>
    </div>
  );
}
