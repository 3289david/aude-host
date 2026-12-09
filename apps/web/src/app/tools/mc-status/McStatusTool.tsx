"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { cx } from "@/components/ui";
import { ShareButtons } from "@/components/ShareButtons";

type R = { address: string; host: string; port: number; srv: boolean; ip: string; online: boolean; latencyMs: number | null; error: string | null;
  status: { online: number; max: number; version: string | null; motd: string; favicon: string | null } | null };

export function McStatusTool() {
  const [addr, setAddr] = useState("");
  const [r, setR] = useState<R | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const check = async (a = addr) => {
    if (!a.trim()) return;
    setBusy(true); setErr("");
    try { setR(await api<R>(`/api/public/mc-status?address=${encodeURIComponent(a.trim())}`)); history.replaceState(null, "", `?address=${encodeURIComponent(a.trim())}`); }
    catch (e) { setR(null); setErr((e as Error).message); }
    setBusy(false);
  };
  // ?address= 로 들어오면 바로 확인 (링크 공유용)
  useEffect(() => { const a = new URLSearchParams(location.search).get("address"); if (a) { setAddr(a); void check(a); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mx-auto max-w-2xl">
      <form onSubmit={(e) => { e.preventDefault(); void check(); }} className="flex gap-2">
        <input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="서버 주소 (예: play.example.com)" autoFocus
          className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.04] px-5 py-3.5 text-[15px] outline-none focus:border-accent" />
        <button disabled={busy || !addr.trim()} className="shrink-0 rounded-full bg-white px-6 py-3.5 font-bold text-[#05060a] disabled:opacity-40">{busy ? "확인 중…" : "확인"}</button>
      </form>
      {err && <p className="mt-4 rounded-2xl bg-bad/10 px-5 py-3 text-sm text-bad">{err}</p>}
      {r && (
        <div className="mt-6 overflow-hidden rounded-3xl border border-line bg-white/[0.03]">
          <div className="flex items-center gap-4 p-6">
            {r.status?.favicon
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={r.status.favicon} alt="" className="h-16 w-16 shrink-0 rounded-xl [image-rendering:pixelated]" />
              : <div className="grid h-16 w-16 shrink-0 place-items-center rounded-xl bg-white/5 text-2xl">⛏</div>}
            <div className="min-w-0 flex-1">
              <div className="truncate text-xl font-extrabold">{r.host}</div>
              <div className="mt-1 flex items-center gap-2 text-sm">
                <i className={cx("h-2.5 w-2.5 rounded-full", r.online ? "bg-emerald-400" : "bg-bad")} />
                {r.online ? <span className="font-semibold text-[#a3e68c]">켜져 있어요</span> : <span className="font-semibold text-bad">접속할 수 없어요</span>}
                {r.latencyMs !== null && <span className="text-muted">· {r.latencyMs}ms</span>}
              </div>
            </div>
            {r.status && <div className="text-right"><div className="text-3xl font-extrabold">{r.status.online}<span className="text-lg text-muted">/{r.status.max}</span></div><div className="text-xs text-muted">접속 중</div></div>}
          </div>
          {r.status?.motd && <div className="whitespace-pre-wrap border-t border-line bg-black/30 px-6 py-4 font-mono text-sm text-white/85">{r.status.motd}</div>}
          <div className="grid gap-x-6 gap-y-2 border-t border-line px-6 py-4 text-sm sm:grid-cols-2">
            <div><span className="text-muted">버전 </span>{r.status?.version ?? "-"}</div>
            <div><span className="text-muted">접속 지점 </span>{r.ip}:{r.port}{r.srv && <span className="ml-1 text-xs text-accent">(SRV)</span>}</div>
            {r.error && <div className="text-bad sm:col-span-2">{r.error}</div>}
          </div>
          <div className="border-t border-line px-6 py-4"><ShareButtons url={`/tools/mc-status?address=${encodeURIComponent(r.address)}`} text={`${r.host} 마크 서버 상태`} /></div>
        </div>
      )}
      <p className="mt-6 text-center text-xs text-muted">자바 에디션 서버를 확인해요. 같은 사람이 10분에 30번까지 확인할 수 있어요.</p>
    </div>
  );
}
