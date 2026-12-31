"use client";
import { useEffect, useRef, useState } from "react";
import type { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { api } from "@/lib/api";
import { toast } from "@/components/ui";
import { findIssue, findEvent, plain, type Issue, type Event, type Fix } from "@/lib/logHelp";
import { ActIcon } from "@/components/FileIcon";
import { EasyView } from "./EasyView";
import type { ServerInfo } from "../types";

type Conn = { kind: "ptero"; socket: string; token: string; canWrite: boolean } | { kind: "lxc"; url: string; canWrite: boolean } | /** 보기만 되는 사람: 로그 글을 주기적으로 읽는다 */ { kind: "read"; lines: string[]; state: string | null; stats: LiveStats | null; canWrite: false };
/** 사용량 한 칸: 쉬운 말과 숫자 */
export type Usage = { label: string; value: string; sub: string; pct: number; tone?: string };
export type LiveStats = { state: string; cpu: number; memoryMb: number; diskMb: number; netRx: number; netTx: number; uptimeMs: number };

/** Pterodactyl Wings 웹소켓 / LXC 에이전트 pty 웹소켓에 직접 연결하는 터미널 */
/** hideInput: 입력창을 밖(작업창)에서 그릴 때. onSender 로 "명령 보내기" 함수를 넘겨준다 */
export function Console({ serverId, server, state, canWrite, onStats, hideInput, onSender, height = 420 }: { serverId: string; server: ServerInfo; /** 콘솔 연결이 알려 주지 않을 때 쓸 상태 */ state?: string | null; canWrite?: boolean; onStats?: (s: Partial<LiveStats>) => void; hideInput?: boolean; onSender?: (send: (cmd: string) => void) => void; height?: number | string }) {
  const el = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const [conn, setConn] = useState<Conn | null>(null);
  const [status, setStatus] = useState("연결 중");
  const [cmd, setCmd] = useState("");
  const history = useRef<string[]>([]);
  const hIdx = useRef(-1);
  // 로그를 한국어로 (기본). 원문이 필요하면 위의 버튼으로
  // 콘솔 로그는 원문 그대로. 쉬운 말은 위의 알림 칸에만 보여 준다
  const tr = (line: string) => line;
  // 고쳐야 할 오류(빨간 카드)와 쉬운 말 알림
  const [issues, setIssues] = useState<Issue[]>([]);
  const [events, setEvents] = useState<(Event & { at: number })[]>([]);
  const lastEvent = useRef(""), lastState = useRef("");
  /** 켜지는 중 월드 준비 % */
  const [progress, setProgress] = useState<number | null>(null);
  const bot = server.category === "DISCORD_BOT", isDb = server.category === "DATABASE";
  const note = (x: Event | null) => {
    if (!x) return;
    const e = bot ? { ...x, text: x.text.replace(/^서버(가|를)/, (_, j: string) => (j === "가" ? "봇이" : "봇을")) } : isDb ? { ...x, text: x.text.replace(/^서버(?=가|를)/, "데이터베이스") } : x;
    const key = e.id;
    if (lastEvent.current === key) return;
    // 켜짐 · 꺼짐은 로그와 연결 상태가 따로 알려 줘서, 상태가 그대로면 한 번만
    if (["up", "down", "starting"].includes(key)) { if (lastState.current === key) return; lastState.current = key; }
    lastEvent.current = key;
    setEvents((v) => [{ ...e, at: Date.now() }, ...v].slice(0, 100));

  };
  const inspect = (line: string) => {
    const pc = /Preparing spawn area: (\d+)%/i.exec(line);
    if (pc) setProgress(Number(pc[1]));
    const i = findIssue(line);
    // 원인을 아는 오류가 있으면 "오류가 났어요"(그 밖의 오류)는 따로 띄우지 않는다
    if (i) setIssues((v) => (v.some((x) => x.id === i.id) || (i.id === "error" && v.some((x) => x.tone === "bad")) ? v : [i, ...v.filter((x) => x.id !== "error")].slice(0, 3)));
    const e = findEvent(line);
    if (e?.id === "up") setIssues((v) => v.filter((x) => x.tone !== "warn" && x.id !== "port" && x.id !== "loop"));
    if (e?.id === "up" || e?.id === "down") setProgress(null);
    if (e?.id === "starting") setIssues([]); // 새로 켜면 지난번 오류는 치운다
    note(e);
  };
  const lxcBuf = useRef("");
  // 쉽게 보기(기본): 쉬운 말 알림만 / 원본 로그: 서버가 낸 글 그대로
  const [easy, setEasy] = useState(true);
  useEffect(() => { if (!easy) setTimeout(() => window.dispatchEvent(new Event("resize")), 30); }, [easy]);

  useEffect(() => {
    let disposed = false;
    let retry: ReturnType<typeof setTimeout>;
    let fit: { fit: () => void } | null = null;
    let shown: string[] = [];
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
          if (c.kind === "read") {
            // 지난번에 보여 준 마지막 줄들 뒤에 새로 생긴 줄만 덧붙인다
            const next = c.lines.filter((l) => l.trim());
            let from = 0;
            for (let n = Math.min(shown.length, next.length); n > 0; n--) if (shown.slice(-n).every((l, i) => l === next[i])) { from = n; break; }
            for (const l of next.slice(from)) { term.writeln(l); inspect(l); }
            shown = next;
            setStatus(c.state ?? "연결됨");
            if (c.stats) onStats?.(c.stats);
            if (c.state) { window.dispatchEvent(new CustomEvent("aude:state", { detail: c.state })); }
            retry = setTimeout(connect, 8000);
          } else if (c.kind === "ptero") {
            const ws = new WebSocket(c.socket);
            wsRef.current = ws;
            ws.onopen = () => ws.send(JSON.stringify({ event: "auth", args: [c.token] }));
            ws.onmessage = async (ev) => {
              const m = JSON.parse(ev.data as string) as { event: string; args?: string[] };
              if (m.event === "auth success") { setStatus("연결됨"); ws.send(JSON.stringify({ event: "send logs", args: [null] })); ws.send(JSON.stringify({ event: "send stats", args: [null] })); }
              else if (m.event === "console output" || m.event === "install output") { const l = m.args?.[0] ?? ""; term.writeln(tr(l)); inspect(l); }
              else if (m.event === "daemon message") { const l = m.args?.[0] ?? ""; term.writeln(l); inspect(l); }
              else if (m.event === "status") {
                const st = m.args?.[0] ?? ""; setStatus(st); onStats?.({ state: st }); window.dispatchEvent(new CustomEvent("aude:state", { detail: st }));
                // 꺼진 봇은 콘솔이 비어 있다. 왜 꺼졌는지 오류 탭과 같은 기록에서 가져온다
                if (st === "offline" && (bot || isDb)) void api<{ errors: Issue[] }>(`/api/servers/${serverId}/bot/errors`).then((r) => { if (!disposed) setIssues((v) => { const known = r.errors.filter((x) => !x.id.startsWith("error-")); return v.length ? v : (known.length ? known : r.errors).slice(0, 2); }); }, () => undefined);
                note(st === "running" ? { id: "up", text: "서버가 켜졌어요", tone: "ok" } : st === "offline" ? { id: "down", text: "서버가 꺼졌어요", tone: "info" } : st === "starting" ? { id: "starting", text: "서버를 켜는 중이에요", tone: "info" } : null);
              }
              else if (m.event === "stats") {
                const s = JSON.parse(m.args?.[0] ?? "{}") as { state: string; cpu_absolute: number; memory_bytes: number; disk_bytes: number; network: { rx_bytes: number; tx_bytes: number }; uptime: number };
                // 봇 · 앱은 "다 켜졌다" 는 신호가 없다. 20초 넘게 돌고 있으면 켜진 것으로 본다
                if (s.state === "starting" && server.category !== "MINECRAFT" && s.uptime > 20_000) {
                  s.state = "running"; setStatus("running"); note({ id: "up", text: "서버가 켜졌어요", tone: "ok" });
                  window.dispatchEvent(new CustomEvent("aude:state", { detail: "running" }));
                }
                onStats?.({ state: s.state, cpu: s.cpu_absolute, memoryMb: s.memory_bytes / 1048576, diskMb: s.disk_bytes / 1048576, netRx: s.network?.rx_bytes, netTx: s.network?.tx_bytes, uptimeMs: s.uptime });
              } else if (m.event === "token expiring" || m.event === "token expired") {
                const n = await api<Conn>(`/api/servers/${serverId}/console`);
                if (n.kind === "ptero") ws.send(JSON.stringify({ event: "auth", args: [n.token] }));
              } else if (m.event === "jwt error") term.writeln(`\x1b[31mAuthentication error: ${m.args?.[0] ?? ""}\x1b[0m`);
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
          term.writeln("\x1b[31mCould not connect to the console. Retrying in 10 seconds...\x1b[0m");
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
    setEvents((v) => [{ id: `cmd-${Date.now()}`, text: `보낸 명령: ${c}`, tone: "info" as const, at: Date.now() }, ...v].slice(0, 100));
    if (conn?.kind === "ptero" && ws?.readyState === 1) { ws.send(JSON.stringify({ event: "send command", args: [c] })); return; }
    if (conn?.kind === "lxc" && ws?.readyState === 1) { ws.send(JSON.stringify({ type: "input", data: c + "\r" })); return; }
    termRef.current?.writeln(`\x1b[36m> ${c}\x1b[0m`);
    try {
      const r = await api<{ result: unknown }>(`/api/servers/${serverId}/command`, { body: { command: c } });
      if (r.result) termRef.current?.writeln(typeof r.result === "string" ? tr(r.result) : JSON.stringify(r.result));
    } catch (e) {
      termRef.current?.writeln("\x1b[31mFailed to send the command.\x1b[0m");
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
    {issues.map((i, at) => (
      <div key={i.id} role="alert" className={i.tone === "bad" ? "rounded-2xl border border-bad/50 bg-bad/10 p-4" : "rounded-2xl border border-warn/50 bg-warn/10 p-4"}>
        <div className="flex items-start gap-3">
          <span className={i.tone === "bad" ? "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-bad text-white" : "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-warn text-[#05060a]"}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M12 8v5M12 16.5v.5" /><path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
          </span>
          <div className="min-w-0 flex-1">
            <div className={i.tone === "bad" ? "font-bold text-bad" : "font-bold text-warn"}>{i.title}</div>
            <div className="mt-0.5 text-sm text-white/80"><b className="text-white/60">원인</b> · {i.cause}</div>
            {i.tone === "bad" && at === issues.findIndex((x) => x.tone === "bad") && <AiBrief serverId={serverId} button={!i.fixes.some((f) => f.kind === "ai")} />}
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
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2 text-sm text-muted"><span className="font-bold text-white">콘솔</span><span className="flex items-center gap-3"><span>{({ running: "켜져 있음", starting: "켜는 중", stopping: "끄는 중", offline: "꺼져 있음" } as Record<string, string>)[status] ?? status}</span><span className="flex rounded-full bg-white/[0.06] p-0.5 font-semibold">
          {([[true, "쉽게 보기"], [false, "원본 로그"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={easy === v} onClick={() => setEasy(v)} className={easy === v ? "rounded-full bg-white px-3 py-1.5 text-[#05060a]" : "rounded-full px-3 py-1.5 text-white/75 hover:text-white"}>{l}</button>)}
        </span></span></div>
      {easy && <EasyView s={server} state={["running", "starting", "stopping", "offline"].includes(status) ? status : state ?? null} events={events} progress={progress} height={height} />}
      <div ref={el} {...(easy ? {} : { "data-con": "" })} className={easy ? "hidden" : "px-2 py-1"} style={{ height }} />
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

type Brief = { summary: string | null; fix: string | null };
const briefs = new Map<string, Promise<Brief>>();
/** 최근 로그 전체를 읽는 것이라 서버마다 한 번. 화면을 다시 열어도 10분 동안은 받은 답을 쓴다 (AI 사용량을 아끼게) */
function loadBrief(serverId: string): Promise<Brief> {
  const key = `aude-ai-brief-${serverId}`;
  try { const c = JSON.parse(sessionStorage.getItem(key) ?? "null") as { at: number; v: Brief } | null; if (c && Date.now() - c.at < 600_000) return Promise.resolve(c.v); } catch { /* 저장소를 못 쓰면 새로 묻는다 */ }
  const hit = briefs.get(serverId);
  if (hit) return hit;
  const p = api<Brief>(`/api/servers/${serverId}/ai/diagnose`, { method: "POST" }).then((v) => { try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), v })); } catch { /* 무시 */ } return v; });
  briefs.set(serverId, p);
  void p.catch(() => undefined).finally(() => setTimeout(() => briefs.delete(serverId), 60_000));
  return p;
}

/** 오류 카드 안의 AI 개요: 무엇이 문제인지 · 해 볼 일을 쉬운 말로 */
function AiBrief({ serverId, button }: { serverId: string; button: boolean }) {
  const [v, setV] = useState<Brief | "loading" | "fail">("loading");
  useEffect(() => {
    let off = false;
    loadBrief(serverId).then((r) => { if (!off) setV(r); }, () => { if (!off) setV("fail"); });
    return () => { off = true; };
  }, [serverId]);
  if (v === "fail" || (v !== "loading" && !v.summary)) return null;
  return (
    <div className="mt-3 rounded-xl border border-accent/30 bg-accent/10 p-3 text-sm">
      <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-accent">
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /></svg>AI 개요
      </div>
      {v === "loading" ? <div className="animate-pulse text-white/60">로그를 읽고 있어요…</div> : (
        <>
          <p className="text-white/90">{v.summary}</p>
          {v.fix && <ul className="mt-1.5 space-y-0.5 text-white/75">{v.fix.split("\n").map((l) => l.replace(/^[-•]\s*/, "").trim()).filter(Boolean).map((l) => <li key={l}>· {l}</li>)}</ul>}
{button && <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("aude:askai", { detail: `콘솔에 이런 오류가 났어. ${v.summary} 고쳐 줘.` }))}
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-bold text-white transition hover:-translate-y-px">AI 로 고치기</button>}
        </>
      )}
    </div>
  );
}
