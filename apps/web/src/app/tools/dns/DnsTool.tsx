"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { cx } from "@/components/ui";

type Dns = { name: string; records: { type: string; value: string }[] };
type Port = { host: string; ip: string; port: number; open: boolean; latencyMs: number | null; error: string | null };
const inp = "min-w-0 flex-1 rounded-full border border-line bg-white/[0.04] px-5 py-3 text-[15px] outline-none focus:border-accent";
const btn = "shrink-0 rounded-full bg-white px-6 py-3 font-bold text-[#05060a] disabled:opacity-40";

export function DnsTool() {
  const [name, setName] = useState(""); const [d, setD] = useState<Dns | null>(null); const [dErr, setDErr] = useState(""); const [dBusy, setDBusy] = useState(false);
  const [host, setHost] = useState(""); const [port, setPort] = useState("25565"); const [p, setP] = useState<Port | null>(null); const [pErr, setPErr] = useState(""); const [pBusy, setPBusy] = useState(false);
  const lookup = async () => { setDBusy(true); setDErr(""); try { setD(await api<Dns>(`/api/public/dns?name=${encodeURIComponent(name)}`)); } catch (e) { setD(null); setDErr((e as Error).message); } setDBusy(false); };
  const check = async () => { setPBusy(true); setPErr(""); try { setP(await api<Port>(`/api/public/port?host=${encodeURIComponent(host)}&port=${encodeURIComponent(port)}`)); } catch (e) { setP(null); setPErr((e as Error).message); } setPBusy(false); };
  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
      <section className="rounded-3xl border border-line bg-white/[0.03] p-6">
        <h2 className="text-xl font-extrabold">도메인 레코드</h2>
        <p className="mt-1 text-sm text-muted">도메인을 연결했는데 안 들어가질 때, 레코드가 제대로 들어갔는지 봐요.</p>
        <form onSubmit={(e) => { e.preventDefault(); void lookup(); }} className="mt-4 flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="example.com" className={inp} />
          <button disabled={dBusy || !name.trim()} className={btn}>{dBusy ? "…" : "조회"}</button>
        </form>
        {dErr && <p className="mt-3 text-sm text-bad">{dErr}</p>}
        {d && (d.records.length === 0 ? <p className="mt-4 text-sm text-muted">레코드가 없어요. 도메인 철자나 등록 상태를 확인해 주세요.</p> : (
          <table className="mt-4 w-full text-sm"><tbody>
            {d.records.map((r, i) => <tr key={i} className="border-t border-line"><td className="w-28 py-2 pr-3 font-semibold text-accent">{r.type}</td><td className="break-all py-2 font-mono text-white/85">{r.value}</td></tr>)}
          </tbody></table>
        ))}
      </section>
      <section className="rounded-3xl border border-line bg-white/[0.03] p-6">
        <h2 className="text-xl font-extrabold">포트 열림 확인</h2>
        <p className="mt-1 text-sm text-muted">친구가 접속을 못 할 때, 바깥에서 그 포트로 들어올 수 있는지 봐요. (마크 기본 25565)</p>
        <form onSubmit={(e) => { e.preventDefault(); void check(); }} className="mt-4 flex gap-2">
          <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="주소 또는 IP" className={inp} />
          <input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" className={cx(inp, "w-24 flex-none text-center")} />
          <button disabled={pBusy || !host.trim() || !port} className={btn}>{pBusy ? "…" : "확인"}</button>
        </form>
        {pErr && <p className="mt-3 text-sm text-bad">{pErr}</p>}
        {p && (
          <div className={cx("mt-4 rounded-2xl px-5 py-4", p.open ? "bg-emerald-500/10" : "bg-bad/10")}>
            <div className={cx("text-lg font-extrabold", p.open ? "text-[#a3e68c]" : "text-bad")}>{p.open ? "열려 있어요" : "닫혀 있어요"}</div>
            <div className="mt-1 text-sm text-white/75">{p.ip}:{p.port}{p.latencyMs !== null ? ` · ${p.latencyMs}ms` : ""}{p.error ? ` · ${p.error}` : ""}</div>
          </div>
        )}
        <p className="mt-4 text-xs text-muted">같은 사람이 10분에 10번까지 확인할 수 있어요.</p>
      </section>
    </div>
  );
}
