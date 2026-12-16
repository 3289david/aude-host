"use client";
import { useEffect, useRef, useState } from "react";
import type { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { api } from "@/lib/api";
import { toast } from "@/components/ui";
import { logKo } from "@/lib/logKo";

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
              else if (m.event === "console output" || m.event === "install output") term.writeln(tr(m.args?.[0] ?? ""));
              else if (m.event === "daemon message") term.writeln(`\x1b[33m[Audest] ${tr(m.args?.[0] ?? "")}\x1b[0m`);
              else if (m.event === "status") { setStatus(m.args?.[0] ?? ""); onStats?.({ state: m.args?.[0] }); }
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
            ws.onmessage = (ev) => term.write(typeof ev.data === "string" ? ev.data : new Uint8Array(ev.data as ArrayBuffer));
            ws.onclose = () => { if (!disposed) { setStatus("연결 끊김, 재연결 중"); retry = setTimeout(connect, 4000); } };
            term.onData((d) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: "input", data: d })); });
            term.onResize(({ cols, rows }) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: "resize", cols, rows })); });
          }
        } catch (e) {
          term.writeln(`\x1b[31m콘솔에 연결하지 못했어요. ${e instanceof Error ? e.message : String(e)}\x1b[0m`);
          setStatus("실패");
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

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-bg">
      <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-1.5 text-xs text-muted"><span>콘솔</span><span className="flex items-center gap-3"><button type="button" onClick={() => setKo((v) => !v)} className="rounded-full border border-line px-2.5 py-0.5 hover:text-white" title="새로 나오는 줄부터 바뀌어요">{ko ? "원문 보기" : "한국어로 보기"}</button><span>{status}</span></span></div>
      <div ref={el} className="px-2 py-1" style={{ height }} />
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
  );
}
