"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { cx, toast } from "@/components/ui";

type Status = { server: boolean; players: string[] | null; log: boolean; rcon: boolean };
type Res = { connected: boolean; status?: Status | null; lines?: { n: number; line: string }[]; last?: number };

const QUICK = [["접속자", "list"], ["저장", "save-all"], ["낮으로", "time set day"], ["맑게", "weather clear"]] as const;

/** Aude Link 웹 관리창: 내 PC 서버의 콘솔 · 명령어 · 접속자 (모든 플랜) */
export function LinkConsole({ id, java }: { id: string; java: boolean }) {
  const [res, setRes] = useState<Res | null>(null);
  const [lines, setLines] = useState<{ n: number; line: string }[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const last = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const r = await api<Res>(`/api/tunnels/${id}/console?after=${last.current}`);
        if (stop) return;
        setRes(r);
        if (r.lines?.length) { setLines((v) => [...v, ...r.lines!].slice(-800)); }
        if (r.last !== undefined) last.current = r.last;
      } catch (e) { if (!stop) setRes({ connected: false }); void e; }
    };
    void load();
    const t = setInterval(() => void load(), 2000);
    return () => { stop = true; clearInterval(t); };
  }, [id]);
  useEffect(() => { if (stick.current) box.current?.scrollTo({ top: box.current.scrollHeight }); }, [lines]);

  const send = async (cmd: string) => {
    const c = cmd.trim().replace(/^\//, "");
    if (!c || sending) return;
    setSending(true);
    setLines((v) => [...v, { n: -Date.now(), line: `> ${c}` }]);
    try {
      const r = await api<{ out: string }>(`/api/tunnels/${id}/console`, { body: { command: c } });
      if (r.out.trim()) setLines((v) => [...v, ...r.out.trim().split("\n").map((line, i) => ({ n: -Date.now() - i - 1, line }))]);
      setText("");
    } catch (e) { toast.err(e); }
    finally { setSending(false); }
  };

  const st = res?.status;
  const canCmd = !!(res?.connected && st?.rcon);

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-[#07080c]">
      {/* 상태 줄 */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-4 py-2.5 text-xs">
        <span className="flex items-center gap-1.5"><i className={cx("h-2 w-2 rounded-full", res?.connected ? "bg-ok" : "bg-white/20")} />{res?.connected ? "프로그램 연결됨" : "프로그램 꺼짐"}</span>
        {res?.connected && st && <span className="flex items-center gap-1.5"><i className={cx("h-2 w-2 rounded-full", st.server ? "bg-ok" : "bg-bad")} />{st.server ? "내 서버 켜짐" : "내 서버 꺼짐"}</span>}
        {st?.players && <span className="text-muted">접속 {st.players.length}명{st.players.length ? ` · ${st.players.slice(0, 8).join(", ")}${st.players.length > 8 ? " …" : ""}` : ""}</span>}
      </div>

      {/* 콘솔 */}
      <div ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 20; }}
        className="h-72 overflow-y-auto px-4 py-3 font-mono text-[12px] leading-5 text-white/80">
        {!res ? <p className="text-muted">불러오는 중</p>
          : !res.connected ? <p className="text-muted">Aude Link 프로그램을 켜면 여기에 서버 콘솔이 나와요.</p>
          : !st?.log ? <p className="text-muted">{java ? "Aude Link 프로그램을 서버 폴더(server.properties 가 있는 곳)에 넣고 실행하면 콘솔이 보여요." : "이 종류는 콘솔을 볼 수 없어요. 접속 상태만 보여요."}</p>
          : lines.length === 0 ? <p className="text-muted">아직 새 로그가 없어요.</p>
          : lines.map((l) => <div key={l.n} className={cx("whitespace-pre-wrap break-all", l.line.startsWith("> ") && "text-accent", /ERROR|Exception/.test(l.line) && "text-bad", /WARN/.test(l.line) && "text-warn")}>{l.line}</div>)}
      </div>

      {/* 명령어 */}
      <div className="border-t border-line p-2.5">
        {res?.connected && st?.log && !st.rcon && <p className="mb-2 px-1 text-xs text-muted">명령어를 쓰려면 Aude Link 를 다시 실행하고 "RCON 켜기" 에 Y 를 누른 뒤 서버를 다시 켜 주세요.</p>}
        <div className="mb-2 flex flex-wrap gap-1.5">
          {QUICK.map(([label, cmd]) => (
            <button key={cmd} disabled={!canCmd || sending} onClick={() => void send(cmd)} className="rounded-full border border-line px-3 py-1 text-xs text-muted transition hover:text-white disabled:opacity-40">{label}</button>
          ))}
        </div>
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <span className="font-mono text-sm font-bold text-accent">&gt;</span>
          <input value={text} onChange={(e) => setText(e.target.value)} disabled={!canCmd} maxLength={1000} spellCheck={false} autoComplete="off"
            placeholder={canCmd ? "명령어 입력 후 Enter" : "명령어를 쓸 수 없어요"} className="min-w-0 flex-1 bg-transparent py-2 font-mono text-sm outline-none placeholder:text-white/25 disabled:opacity-50" />
          <button disabled={!canCmd || !text.trim() || sending} className="grid h-9 w-9 place-items-center rounded-xl bg-white text-lg font-bold text-[#05060a] disabled:opacity-30">↑</button>
        </form>
      </div>
    </div>
  );
}
