"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { Select, useApi, cx, toast } from "@/components/ui";

type Msg = { role: "user" | "assistant"; content: string; done?: string[] };
type Pending = { tool: string; args: Record<string, unknown>; summary: string };
type Turn = { reply: string; pending?: Pending; used?: string[] };
type Srv = { id: string; name: string };
type Zone = { id: string; name: string };
type Ctx = { server: string; domain: string };

const KEY = "aude_chat";
const IDEAS = ["서버 상태 어때?", "서버 켜 줘", "최근 로그 보여 줘"];
const DOING: Record<string, string> = { list_servers: "서버 목록", server_status: "상태", recent_logs: "로그", list_domains: "도메인", dns_records: "DNS", power_server: "전원", send_command: "콘솔", create_backup: "백업", add_dns_record: "DNS 추가", delete_dns_record: "DNS 삭제" };

/** 슬래시 명령: AI 없이 바로 실행 (익숙한 사람용) */
type Slash = { cmd: string; hint: string; need: "server" | "domain" | null; make: (rest: string, c: Ctx) => { tool: string; args: Record<string, unknown> } | string };
const SLASH: Slash[] = [
  { cmd: "/상태", hint: "서버 상태", need: "server", make: (_, c) => ({ tool: "server_status", args: { server: c.server } }) },
  { cmd: "/켜기", hint: "서버 켜기", need: "server", make: (_, c) => ({ tool: "power_server", args: { server: c.server, action: "start" } }) },
  { cmd: "/끄기", hint: "서버 끄기", need: "server", make: (_, c) => ({ tool: "power_server", args: { server: c.server, action: "stop" } }) },
  { cmd: "/재시작", hint: "다시 시작", need: "server", make: (_, c) => ({ tool: "power_server", args: { server: c.server, action: "restart" } }) },
  { cmd: "/로그", hint: "최근 로그", need: "server", make: (_, c) => ({ tool: "recent_logs", args: { server: c.server, lines: 60 } }) },
  { cmd: "/명령", hint: "콘솔에 보내기 (예: /명령 say 안녕)", need: "server", make: (r, c) => (r ? { tool: "send_command", args: { server: c.server, command: r } } : "보낼 명령을 함께 적어 주세요. 예) /명령 say 안녕") },
  { cmd: "/백업", hint: "지금 백업", need: "server", make: (_, c) => ({ tool: "create_backup", args: { server: c.server } }) },
  { cmd: "/목록", hint: "내 서버", need: null, make: () => ({ tool: "list_servers", args: {} }) },
  { cmd: "/도메인", hint: "내 도메인", need: null, make: () => ({ tool: "list_domains", args: {} }) },
  { cmd: "/dns", hint: "DNS 레코드", need: "domain", make: (_, c) => ({ tool: "dns_records", args: { domain: c.domain } }) },
];

/** 대시보드 첫 화면: 말하면 AI 가 하고, / 로 시작하면 바로 실행한다 */
export function Assistant({ name }: { name?: string } = {}) {
  const servers = useApi<Srv[]>("/api/servers?ws=1");
  const zones = useApi<Zone[]>("/api/zones?ws=1");
  const [msgs, setMsgs] = useState<Msg[]>([]), [pending, setPending] = useState<Pending | null>(null);
  const [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const [serverId, setServerId] = useState(""), [domainId, setDomainId] = useState("");
  const scroller = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (s?.msgs) { setMsgs(s.msgs); setServerId(s.serverId ?? ""); setDomainId(s.domainId ?? ""); } } catch { /* 처음 */ } }, []);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify({ msgs: msgs.slice(-40), serverId, domainId })); }, [msgs, serverId, domainId]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [msgs.length, pending, busy]);

  const ctx: Ctx = { server: serverId, domain: domainId };
  const call = async (body: Record<string, unknown>, next: Msg[]) => {
    setBusy(true);
    try {
      const r = await api<Turn>("/api/assistant", { body: { ...body, serverId: serverId || null, domainId: domainId || null } });
      setMsgs([...next, { role: "assistant", content: r.reply, done: r.used }]);
      setPending(r.pending ?? null);
    } catch (e) { toast.err(e); setMsgs(next); } finally { setBusy(false); input.current?.focus(); }
  };
  const runSlash = (raw: string, next: Msg[]) => {
    const [head = "", ...rest] = raw.split(" ");
    const s = SLASH.find((x) => x.cmd === head.toLowerCase());
    if (!s) { setMsgs([...next, { role: "assistant", content: `없는 명령이에요. / 를 누르면 쓸 수 있는 명령이 나와요.` }]); return; }
    if (s.need === "server" && !serverId) { setMsgs([...next, { role: "assistant", content: "아래에서 서버를 먼저 골라 주세요." }]); return; }
    if (s.need === "domain" && !domainId) { setMsgs([...next, { role: "assistant", content: "아래에서 도메인을 먼저 골라 주세요." }]); return; }
    const m = s.make(rest.join(" ").trim(), ctx);
    if (typeof m === "string") { setMsgs([...next, { role: "assistant", content: m }]); return; }
    void call({ run: m }, next);
  };
  const send = (raw?: string) => {
    const m = (raw ?? text).trim();
    if (!m || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: m }];
    setText(""); setPending(null); setMsgs(next);
    if (m.startsWith("/")) return runSlash(m, next);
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
  const reset = () => { setMsgs([]); setPending(null); localStorage.removeItem(KEY); };

  const menu = text.startsWith("/") && !text.includes(" ") ? SLASH.filter((x) => x.cmd.startsWith(text.toLowerCase())) : [];
  const chip = "rounded-full px-2.5 py-1 text-xs text-muted transition hover:bg-white/[0.06] hover:text-white";
  const box = (
    <div className="relative">
      {menu.length > 0 && (
        <div className="absolute bottom-full left-0 mb-2 max-h-72 w-full max-w-xs overflow-y-auto rounded-2xl border border-line bg-[#0b0c12] py-1 shadow-xl">
          {menu.map((x) => <button key={x.cmd} type="button" onClick={() => { setText(`${x.cmd} `); input.current?.focus(); }} className="flex w-full items-baseline gap-3 px-4 py-2 text-left text-sm hover:bg-white/[0.06]"><code className="text-white">{x.cmd}</code><span className="text-xs text-muted">{x.hint}</span></button>)}
        </div>
      )}
      <div className="rounded-2xl border border-line bg-white/[0.03] focus-within:border-white/30">
        <div className="flex items-end gap-2 pl-4 pr-2 pt-1">
          <textarea ref={input} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} autoFocus
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (menu.length === 1 && text !== menu[0]!.cmd) setText(`${menu[0]!.cmd} `); else send(); } }}
            placeholder="무엇이든 말하거나, / 로 명령" className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-base outline-none placeholder:text-white/30 md:text-[15px]" />
          <button onClick={() => send()} disabled={!text.trim() || busy} aria-label="보내기" className="mb-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-base font-bold text-[#05060a] disabled:opacity-20">↑</button>
        </div>
        <div className="flex flex-wrap items-center gap-1 px-2 pb-2">
          <Select aria-label="서버" className="!w-auto !border-0 !bg-transparent !py-1 !text-xs !text-muted" value={serverId} onChange={(e) => setServerId(e.target.value)}>
            <option value="">서버 고르기</option>
            {(servers.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
          <Select aria-label="도메인" className="!w-auto !border-0 !bg-transparent !py-1 !text-xs !text-muted" value={domainId} onChange={(e) => setDomainId(e.target.value)}>
            <option value="">도메인 고르기</option>
            {(zones.data ?? []).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </Select>
          {serverId && <span className="ml-auto flex flex-wrap gap-0.5">
            {([["켜기", "/켜기"], ["끄기", "/끄기"], ["재시작", "/재시작"], ["로그", "/로그"]] as const).map(([l, c]) => <button key={c} type="button" disabled={busy} onClick={() => send(c)} className={chip}>{l}</button>)}
            <Link href={`/servers/${serverId}`} className={chip}>관리 →</Link>
          </span>}
        </div>
      </div>
    </div>
  );

  // 화면 높이에 맞춘다: 위 줄(3.5rem) · 본문 여백을 빼고, 휴대폰은 위쪽 메뉴 줄만큼 더 뺀다
  const frame = "mx-auto flex w-full max-w-2xl flex-col h-[calc(100dvh-10rem)] md:h-[calc(100dvh-8.5rem)]";
  if (!msgs.length) return (
    <div className={cx(frame, "justify-center")}>
      <h1 className="text-center text-xl font-bold tracking-tight md:text-2xl">{name ? `${name}님, ` : ""}무엇을 해 드릴까요?</h1>
      <div className="mt-6">{box}</div>
      <div className="mt-3 flex flex-wrap justify-center gap-1">{IDEAS.map((q) => <button key={q} onClick={() => send(q)} className={chip}>{q}</button>)}</div>
    </div>
  );

  return (
    <div className={frame}>
      <div ref={scroller} className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
        {msgs.map((m, i) => m.role === "user"
          ? <div key={i} className="flex justify-end"><div className="max-w-[88%] whitespace-pre-wrap break-words rounded-2xl bg-white/[0.08] px-4 py-2 text-[15px] md:max-w-[80%]">{m.content}</div></div>
          : <div key={i} className="max-w-full md:max-w-[90%]">
              {m.done?.length ? <div className="mb-1 text-[11px] text-muted">{[...new Set(m.done)].map((d) => DOING[d] ?? d).join(" · ")} 확인함</div> : null}
              <div className="whitespace-pre-wrap break-words text-[15px] leading-7">{m.content}</div>
            </div>)}
        {pending && (
          <div className="pop-in flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3">
            <span className="min-w-0 flex-1 text-sm">{pending.summary}</span>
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
