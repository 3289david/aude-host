"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api";
import { Loading, useApi, useAction, cx, ask } from "@/components/ui";
import type { TabProps } from "../types";

type P = { online: { count: number; max: number; players: string[] }; whitelist: { name: string }[]; banned: { name: string; reason: string }[]; ops: { name: string }[] };
type Sec = "online" | "whitelist" | "ops" | "banned";

const box = "rounded-3xl border border-line bg-white/[0.02] p-4 md:p-6";
const small = "rounded-full border border-line px-4 py-2 text-xs font-semibold text-muted transition hover:border-white/40 hover:text-white disabled:opacity-40";

/** 플레이어: 왼쪽 세로 메뉴(접속 중 · 화이트리스트 · OP · 밴) + 오른쪽 목록 */
export function Players({ s }: TabProps) {
  const d = useApi<P>(`/api/servers/${s.id}/mc/players`);
  // 10초마다 알아서 새로 불러온다
  useEffect(() => { const t = setInterval(() => void d.reload(), 10_000); return () => clearInterval(t); }, [d.reload]);
  const { busy, run } = useAction();
  const [sec, setSec] = useState<Sec>("online");
  const [name, setName] = useState("");
  const act = (action: string, player?: string, reason?: string, msg = "보냈어요.") => run(`${action}:${player ?? ""}`, async () => { await api(`/api/servers/${s.id}/mc/players`, { body: { action, player, reason } }); setTimeout(() => void d.reload(), 1200); }, msg);
  if (!d.data) return <Loading error={d.error} />;
  const x = d.data;
  const isOp = (n: string) => x.ops.some((o) => o.name.toLowerCase() === n.toLowerCase());

  const nav: { id: Sec; label: string; n: number }[] = [
    { id: "online", label: "접속 중", n: x.online.count },
    { id: "whitelist", label: "화이트리스트", n: x.whitelist.length },
    { id: "ops", label: "OP", n: x.ops.length },
    { id: "banned", label: "밴", n: x.banned.length },
  ];

  // 위쪽 추가 칸 (접속 중 제외)
  const add = sec !== "online" && (
    <form className="flex gap-2" onSubmit={(e) => {
      e.preventDefault();
      const n = name.trim(); if (!n) return;
      const a = sec === "whitelist" ? "whitelistAdd" : sec === "ops" ? "op" : "ban";
      if (sec === "banned") void (async () => { const r = await ask.prompt(`${n} 밴 사유`, "", { placeholder: "비워도 돼요", ok: "밴" }); if (r !== null) { await act("ban", n, r, "밴했어요."); setName(""); } })();
      else void act(a, n, undefined, "추가했어요.").then(() => setName(""));
    }}>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={16} placeholder="닉네임" className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 text-sm outline-none focus:border-accent" />
      <button disabled={!name.trim()} className={cx("rounded-full px-5 py-2.5 text-sm font-bold disabled:opacity-40", sec === "banned" ? "bg-bad text-white" : "bg-white text-[#05060a]")}>{sec === "banned" ? "밴" : "추가"}</button>
    </form>
  );

  const row = (n: string, right: React.ReactNode, sub?: string) => (
    <div key={n} className="flex flex-wrap items-center gap-3 py-3.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img loading="lazy" decoding="async" src={`https://mc-heads.net/avatar/${encodeURIComponent(n)}/64`} alt="" className="h-12 w-12 rounded-xl bg-white/5" />
      <span className="min-w-0 flex-1"><span className="block truncate text-base font-bold">{n}</span>{sub && <span className="block truncate text-xs text-muted">{sub}</span>}</span>
      <span className="flex gap-1.5 max-sm:w-full max-sm:[&>button]:flex-1">{right}</span>
    </div>
  );
  const empty = (t: string) => <p className="py-10 text-center text-sm text-muted">{t}</p>;

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[200px_1fr]">
      <div className="no-bar flex gap-1 overflow-x-auto md:flex-col">
        {nav.map((n) => (
          <button key={n.id} onClick={() => { setSec(n.id); setName(""); }}
            className={cx("flex items-center justify-between gap-3 whitespace-nowrap rounded-full px-4 py-2 text-left text-sm font-semibold transition md:rounded-xl", sec === n.id ? "bg-accent/20 text-white" : "text-muted hover:bg-white/[0.04] hover:text-white")}>
            {n.label}<span className="text-xs tabular-nums text-muted">{n.n}</span>
          </button>
        ))}
      </div>

      <div key={sec} className="sub-in min-w-0">
        <section className={box}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="min-w-0 flex-1 text-lg font-bold">
              {sec === "online" ? <>접속 중 <span className="text-muted">{x.online.count} / {x.online.max}</span></> : nav.find((n) => n.id === sec)!.label}
            </h2>
            {sec === "whitelist" && (
              <div className="flex gap-1.5">
                <button onClick={() => void act("whitelistOn", undefined, undefined, "화이트리스트를 켰어요.")} className={small}>켜기</button>
                <button onClick={() => void act("whitelistOff", undefined, undefined, "화이트리스트를 껐어요.")} className={small}>끄기</button>
              </div>
            )}
          </div>
          {add && <div className="mb-3">{add}</div>}

          <div className="divide-y divide-line">
            {sec === "online" && (x.online.players.length === 0 ? empty("접속한 사람이 없어요.") : x.online.players.map((p) => row(p, <>
              <button disabled={!!busy} onClick={() => void act(isOp(p) ? "deop" : "op", p, undefined, isOp(p) ? "OP 를 뺐어요." : "OP 를 줬어요.")} className={cx(small, isOp(p) && "border-warn/50 text-warn")}>{isOp(p) ? "OP 빼기" : "OP"}</button>
              <button onClick={async () => { const r = await ask.prompt(`${p} 추방 사유`, "", { placeholder: "비워도 돼요", ok: "추방" }); if (r !== null) void act("kick", p, r, "추방했어요."); }} className={small}>추방</button>
              <button onClick={async () => { const r = await ask.prompt(`${p} 밴 사유`, "", { placeholder: "비워도 돼요", ok: "밴" }); if (r !== null) void act("ban", p, r, "밴했어요."); }} className={cx(small, "hover:border-bad/60 hover:text-bad")}>밴</button>
            </>, isOp(p) ? "OP" : undefined)))}

            {sec === "whitelist" && (x.whitelist.length === 0 ? empty("아직 없어요.") : x.whitelist.map((w) => row(w.name,
              <button disabled={!!busy} onClick={() => void act("whitelistRemove", w.name, undefined, "뺐어요.")} className={small}>빼기</button>,
              x.online.players.includes(w.name) ? "접속 중" : undefined)))}

            {sec === "ops" && (x.ops.length === 0 ? empty("아직 없어요.") : x.ops.map((o) => row(o.name,
              <button disabled={!!busy} onClick={() => void act("deop", o.name, undefined, "OP 를 뺐어요.")} className={small}>빼기</button>,
              x.online.players.includes(o.name) ? "접속 중" : undefined)))}

            {sec === "banned" && (x.banned.length === 0 ? empty("밴된 사람이 없어요.") : x.banned.map((b) => row(b.name,
              <button disabled={!!busy} onClick={() => void act("pardon", b.name, undefined, "밴을 풀었어요.")} className={small}>풀기</button>,
              b.reason || undefined)))}
          </div>
        </section>
      </div>
    </div>
  );
}
