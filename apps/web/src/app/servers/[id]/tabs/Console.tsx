"use client";
import { useEffect, useRef, useState } from "react";
import type { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { api } from "@/lib/api";
import { toast } from "@/components/ui";
import { logKo } from "@/lib/logKo";
import { findIssue, findEvent, plain, type Issue, type Event, type Fix } from "@/lib/logHelp";
import { ActIcon } from "@/components/FileIcon";

type Conn = { kind: "ptero"; socket: string; token: string; canWrite: boolean } | { kind: "lxc"; url: string; canWrite: boolean };
export type LiveStats = { state: string; cpu: number; memoryMb: number; diskMb: number; netRx: number; netTx: number; uptimeMs: number };

/** Pterodactyl Wings 웹소켓 / LXC 에이전트 pty 웹소켓에 직접 연결하는 터미널 */
/** hideInput: 입력창을 밖(작업창)에서 그릴 때. onSender 로 "명령 보내기" 함수를 넘겨준다 */
export function Console({ serverId, canWrite, onStats, hideInput, onSender, height = 420 }: { serverId: string; canWrite?: boolean; onStats?: (s: Partial<LiveStats>) => void; hideInput?: boolean; onSender?: (send: (cmd: string) => void) => void; height?: number }) {
  const el = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [conn, setConn] = useState<Conn | null>(null);
  const [status, setStatus] = useState("연결 중");
  const [cmd, setCmd] = useState("");
  const history = useRef<string[]>([]);
  const hIdx = useRef(-1);
  // 로그를 한국어로 (기본). 원문이 필요하면 위의 버튼으로
  const [ko, setKo] = useState(true);
  const koRef = useRef(true);
  koRef.current = ko;
  const tr = (line: string) => (koRef.current ? logKo(line) : line);
  // 고쳐야 할 오류(빨간 카드)와 쉬운 말 알림
  const [issues, setIssues] = useState<Issue[]>([]);
  const [events, setEvents] = useState<(Event & { at: number })[]>([]);
  const lastEvent = useRef("");
  const note = (e: Event | null) => {
    if (!e) return;
    const key = e.id;
    if (lastEvent.current === key) return;
    lastEvent.current = key;
    setEvents((v) => [{ ...e, at: Date.now() }, ...v].slice(0, 80));
    const color = e.tone === "ok" ? "32" : e.tone === "warn" ? "33" : "36";
    termRef.current?.writeln(`\x1b[1;${color}m● ${e.text}\x1b[0m`);
  };
  const inspect = (line: string) => {
    const i = findIssue(line);
    if (i) setIssues((v) => (v.some((x) => x.id === i.id) ? v : [i, ...v].slice(0, 3)));
    const e = findEvent(line);
    if (e?.id === "up") setIssues((v) => v.filter((x) => x.tone !== "warn" && x.id !== "port" && x.id !== "loop"));
    note(e);
  };
  const lxcBuf = useRef("");
  // 쉽게 보기(알림만) / 전체 기록(원래 콘솔). 처음엔 쉽게 보기
  const [easy, setEasy] = useState(true);
  useEffect(() => { if (!easy) setTimeout(() => window.dispatchEvent(new Event("resize")), 30); }, [easy]);

  useEffect(() => {
    let disposed = false;
    let retry: ReturnType<typeof setTimeout>;
    let fit: { fit: () => void } | null = null;
    const onResize = () => fit?.fit();

    (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import("@xterm/xterm"), import("@xterm/addon-fit")]);
      if (disposed || !el.current) return;
      const term = new Terminal({ convertEol: true, fontSize: 13, fontFamily: "JetBrains Mono, Menlo, Cascadia Mono, Consolas, Malgun Gothic, monospace", theme: { background: "#0b0d12", foreground: "#e6e8ee" }, scrollback: 5000, disableStdin: true });
      const f = new FitAddon();
      term.loadAddon(f);
      term.open(el.current);
      f.fit();
      fit = f;
      termRef.current = term;
      window.addEventListener("resize", onResize);

      const connect = async () => {
        try {
          const c = await api<Conn>(`/api/servers/${serverId}/console`);
          if (disposed) return;
          setConn(c);
          if (c.kind === "ptero") {
            const ws = new WebSocket(c.socket);
            wsRef.current = ws;
            ws.onopen = () => ws.send(JSON.stringify({ event: "auth", args: [c.token] }));
            ws.onmessage = async (ev) => {
              const m = JSON.parse(ev.data as string) as { event: string; args?: string[] };
              if (m.event === "auth success") { setStatus("연결됨"); ws.send(JSON.stringify({ event: "send logs", args: [null] })); ws.send(JSON.stringify({ event: "send stats", args: [null] })); }
              else if (m.event === "console output" || m.event === "install output") { const l = m.args?.[0] ?? ""; term.writeln(tr(l)); inspect(l); }
              else if (m.event === "daemon message") { const l = m.args?.[0] ?? ""; term.writeln(`\x1b[33m[Audest] ${tr(l)}\x1b[0m`); inspect(l); }
              else if (m.event === "status") {
                const st = m.args?.[0] ?? ""; setStatus(st); onStats?.({ state: st }); window.dispatchEvent(new CustomEvent("aude:state", { detail: st }));
                note(st === "running" ? { id: "up", text: "서버가 켜졌어요", tone: "ok" } : st === "offline" ? { id: "down", text: "서버가 꺼졌어요", tone: "info" } : st === "starting" ? { id: "starting", text: "서버를 켜는 중이에요", tone: "info" } : null);
              }
              else if (m.event === "stats") {
                const s = JSON.parse(m.args?.[0] ?? "{}") as { state: string; cpu_absolute: number; memory_bytes: number; disk_bytes: number; network: { rx_bytes: number; tx_bytes: number }; uptime: number };
                onStats?.({ state: s.state, cpu: s.cpu_absolute, memoryMb: s.memory_bytes / 1048576, diskMb: s.disk_bytes / 1048576, netRx: s.network?.rx_bytes, netTx: s.network?.tx_bytes, uptimeMs: s.uptime });
              } else if (m.event === "token expiring" || m.event === "token expired") {
                const n = await api<Conn>(`/api/servers/${serverId}/console`);
                if (n.kind === "ptero") ws.send(JSON.stringify({ event: "auth", args: [n.token] }));
              } else if (m.event === "jwt error") term.writeln(`\x1b[31m인증 오류: ${m.args?.[0] ?? ""}\x1b[0m`);
            };
            ws.onclose = () => { if (!disposed) { setStatus("연결 끊김, 재연결 중"); retry = setTimeout(connect, 4000); } };
          } else {
            const ws = new WebSocket(c.url);
            ws.binaryType = "arraybuffer";
            wsRef.current = ws;
            term.options.disableStdin = !c.canWrite;
            ws.onopen = () => { setStatus("연결됨"); ws.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows })); };
            const dec = new TextDecoder();
            ws.onmessage = (ev) => {
              const text = typeof ev.data === "string" ? ev.data : dec.decode(new Uint8Array(ev.data as ArrayBuffer), { stream: true });
              term.write(text);
              // 줄 단위로 모아서 오류 · 알림 찾기
              const lines = (lxcBuf.current + text).split("\n");
              lxcBuf.current = (lines.pop() ?? "").slice(-2000);
              for (const l of lines) { const p = plain(l); if (p.trim()) inspect(p); }
            };
            ws.onclose = () => { if (!disposed) { setStatus("연결 끊김, 재연결 중"); retry = setTimeout(connect, 4000); } };
            term.onData((d) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: "input", data: d })); });
            term.onResize(({ cols, rows }) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: "resize", cols, rows })); });
          }
        } catch (e) {
          term.writeln(`\x1b[31m콘솔에 연결하지 못했어요. ${e instanceof Error ? e.message : String(e)}\x1b[0m`);
          setStatus("실패");
          note({ id: "conn-fail", text: "콘솔에 아직 연결하지 못했어요. 잠시 뒤 다시 연결해요.", tone: "warn" });
          if (!disposed) retry = setTimeout(connect, 10000);
        }
      };
      void connect();
    })();

    return () => { disposed = true; clearTimeout(retry); window.removeEventListener("resize", onResize); wsRef.current?.close(); termRef.current?.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId]);

  /** 명령 보내기: 실시간 연결이 열려 있으면 그쪽으로, 아니면 서버 API 로 */
  const send = async (raw?: string) => {
    const c = (raw ?? cmd).trim();
    if (!c) return;
    const ws = wsRef.current;
    history.current.unshift(c);
    hIdx.current = -1;
    if (raw === undefined) setCmd("");
    setEvents((v) => [{ id: `cmd-${Date.now()}`, text: `› ${c}`, tone: "info" as const, at: Date.now() }, ...v].slice(0, 80));
    if (conn?.kind === "ptero" && ws?.readyState === 1) { ws.send(JSON.stringify({ event: "send command", args: [c] })); return; }
    if (conn?.kind === "lxc" && ws?.readyState === 1) { ws.send(JSON.stringify({ type: "input", data: c + "\r" })); return; }
    termRef.current?.writeln(`\x1b[36m> ${c}\x1b[0m`);
    try {
      const r = await api<{ result: unknown }>(`/api/servers/${serverId}/command`, { body: { command: c } });
      if (r.result) termRef.current?.writeln(typeof r.result === "string" ? tr(r.result) : JSON.stringify(r.result));
    } catch (e) {
      termRef.current?.writeln(`\x1b[31m보내지 못했어요: ${e instanceof Error ? e.message : String(e)}\x1b[0m`);
      toast.err(e);
    }
  };

  // 밖에서 쓰는 "명령 보내기": 늘 최신 연결을 쓰도록 매번 넘긴다
  const sendRef = useRef(send);
  sendRef.current = send;
  useEffect(() => { onSender?.((c) => void sendRef.current(c)); }, [onSender]);

  const fix = async (f: Fix) => {
    if (f.kind === "goto") window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main: f.main, sub: f.sub } }));
    else if (f.kind === "eula") window.dispatchEvent(new Event("aude:eula"));
    else if (f.kind === "ai") window.dispatchEvent(new CustomEvent("aude:askai", { detail: f.prompt }));
    else if (f.kind === "power") {
      try { await api(`/api/servers/${serverId}/power`, { body: { action: f.action } }); toast.ok(f.action === "restart" ? "다시 켜는 중이에요." : "켜는 중이에요."); setIssues([]); } catch (e) { toast.err(e); }
    }
  };

  return (
    <div className="space-y-3">
    {issues.map((i) => (
      <div key={i.id} role="alert" className={i.tone === "bad" ? "rounded-2xl border border-bad/50 bg-bad/10 p-4" : "rounded-2xl border border-warn/50 bg-warn/10 p-4"}>
        <div className="flex items-start gap-3">
          <span className={i.tone === "bad" ? "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-bad text-white" : "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-warn text-[#05060a]"}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 8v5M12 16.5v.5" /><path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
          </span>
          <div className="min-w-0 flex-1">
            <div className={i.tone === "bad" ? "font-bold text-bad" : "font-bold text-warn"}>{i.title}</div>
            <div className="mt-0.5 text-sm text-white/80"><b className="text-white/60">원인</b> · {i.cause}</div>
            <details className="mt-1 text-xs text-muted"><summary className="cursor-pointer select-none hover:text-white">로그 원문 보기</summary><code className="mt-1 block whitespace-pre-wrap break-all rounded-lg bg-black/40 p-2 font-mono">{i.line}</code></details>
            <div className="mt-3 flex flex-wrap gap-2">
              {i.fixes.map((f, n) => (
                <button key={f.label} onClick={() => void fix(f)}
                  className={n === 0 ? "inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a] transition hover:-translate-y-px" : "inline-flex items-center gap-1.5 rounded-full border border-white/25 px-4 py-2 text-sm font-semibold transition hover:border-white/50"}>
                  <ActIcon name={f.kind === "ai" ? "wand" : f.kind === "power" ? "refresh" : f.kind === "eula" ? "play" : "up"} size={14} />{n === 0 ? `해결하기 · ${f.label}` : f.label}
                </button>
              ))}
            </div>
          </div>
          <button onClick={() => setIssues((v) => v.filter((x) => x.id !== i.id))} aria-label="닫기" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-white"><ActIcon name="x" /></button>
        </div>
      </div>
    ))}
    <div className="overflow-hidden rounded-xl border border-line bg-bg">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-2.5">
        <div className="min-w-0"><div className="text-sm font-bold">콘솔</div><div className="text-xs text-muted">서버에서 생긴 일을 보여 줘요</div></div>
        <span className="flex items-center gap-3 text-xs text-muted">
          <span className="flex rounded-full bg-white/[0.06] p-0.5 font-semibold">
            {([[true, "쉽게 보기"], [false, "전체 기록"]] as const).map(([v, l]) => <button key={l} type="button" onClick={() => setEasy(v)} className={easy === v ? "rounded-full bg-white px-3 py-1 text-[#05060a]" : "rounded-full px-3 py-1 hover:text-white"}>{l}</button>)}
          </span>
          {!easy && <button type="button" onClick={() => setKo((v) => !v)} className="rounded-full border border-line px-2.5 py-0.5 hover:text-white" title="새로 나오는 줄부터 바뀌어요">{ko ? "원문" : "한국어"}</button>}<span>{({ running: "켜져 있음", starting: "켜는 중", stopping: "끄는 중", offline: "꺼져 있음" } as Record<string, string>)[status] ?? status}</span></span></div>
      {easy && (
        <div className="overflow-y-auto px-4 py-3" style={{ height }}>
          {events.length === 0 ? (
            <div className="grid h-full place-items-center text-center text-sm text-muted">서버를 켜면 여기에 소식이 올라와요.</div>
          ) : (
            <ol className="space-y-1.5">
              {events.map((e) => (
                <li key={e.at + e.id} className="flex items-start gap-3 rounded-xl px-2 py-1.5 hover:bg-white/[0.03]">
                  <span className="w-12 shrink-0 pt-0.5 text-xs text-muted">{new Date(e.at).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }).replace("오전 ", "").replace("오후 ", "")}</span>
                  <i className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.tone === "ok" ? "bg-ok" : e.tone === "warn" ? "bg-warn" : "bg-white/40"}`} />
                  <span className={`min-w-0 flex-1 break-words text-sm ${e.tone === "ok" ? "text-white" : e.tone === "warn" ? "text-warn" : "text-white/75"}`}>{e.text}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      <div ref={el} className={easy ? "hidden" : "px-2 py-1"} style={{ height }} />
      {!hideInput && (conn ? conn.canWrite : canWrite) && (
        <form className="flex items-center gap-2 border-t border-line bg-black/30 px-3 py-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <span className="font-mono text-sm font-bold text-accent">&gt;</span>
          <input value={cmd} onChange={(e) => setCmd(e.target.value)} autoComplete="off" spellCheck={false}
            placeholder="명령어 입력 후 Enter (예: say 안녕, op 닉네임, list)"
            className="min-w-0 flex-1 bg-transparent py-2 font-mono text-sm outline-none placeholder:text-white/25"
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") { e.preventDefault(); hIdx.current = Math.min(history.current.length - 1, hIdx.current + 1); setCmd(history.current[hIdx.current] ?? ""); }
              if (e.key === "ArrowDown") { e.preventDefault(); hIdx.current = Math.max(-1, hIdx.current - 1); setCmd(hIdx.current < 0 ? "" : history.current[hIdx.current] ?? ""); }
            }} />
          <button disabled={!cmd.trim()} aria-label="보내기" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-lg font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-30">↑</button>
        </form>
      )}
    </div>
    </div>
  );
}
