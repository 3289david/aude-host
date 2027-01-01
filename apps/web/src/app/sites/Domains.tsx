"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { Loading, useApi, useAction, Copy, Modal, cx, toast, ask } from "@/components/ui";
import { KINDS } from "../pools/shared";

type Rec = { type: "A" | "CNAME" | "SRV"; name: string; value: string };
type Check = { record: Rec; ok: boolean; found: string };
type Dom = { id: string; type: "SUBDOMAIN" | "CUSTOM"; hostname: string; verified: boolean; address: string; records: Rec[] };
type Kind = "minecraft" | "bedrock" | "teamspeak" | "web" | "tcp";
type Srv = { id: string; name: string; category: string; base: string; status: string; kind: Kind; endpoint: string | null; defaultAddress: string | null; domains: Dom[] };
type Data = { servers: Srv[]; bases: string[]; used: number; limit: number };

const KIND_LABEL: Record<Kind, string> = { minecraft: "포트 없이 접속", bedrock: "주소:포트로 접속", teamspeak: "포트 없이 접속", web: "HTTPS 자동", tcp: "주소:포트로 접속" };
const clean = (v: string) => v.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 32);

export function Domains() {
  const q = useApi<Data>("/api/domains");
  const { busy, run } = useAction();
  const [sub, setSub] = useState("");
  const [base, setBase] = useState("");
  const [picking, setPicking] = useState(false);
  if (!q.data) return <div className="mx-auto max-w-6xl px-5 py-10"><Loading error={q.error} /></div>;
  const d = q.data;
  const b = base || d.bases[0] || "";
  const left = Math.max(0, d.limit - d.used);
  const can = sub.length >= 3 && d.servers.length > 0 && left > 0;
  // 마크 서버는 mine.pub, 나머지는 krl.kr 이라 고른 끝주소를 쓰는 서버만 보여 준다
  const fit = d.servers.filter((s) => s.base === b);
  const open = () => { if (can) setPicking(true); };
  const create = (sid: string) => run(`new${sid}`, async () => {
    await api(`/api/servers/${sid}/domains`, { body: { type: "SUBDOMAIN", name: `${sub}.${b}` } });
    setSub(""); setPicking(false); await q.reload();
  }, "주소를 만들었어요.");

  return (
    <div>
      <section className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0 bg-[radial-gradient(55%_60%_at_50%_0%,rgba(139,107,255,.25),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-16 text-center md:py-24">
          <h1 className="fp-h font-extrabold tracking-tight"><span className="text-grad">내 서버에</span><br /><span className="text-grad-accent">주소를 달아요.</span></h1>

          <div className="mx-auto mt-12 max-w-3xl">
            <div className="flex items-center rounded-3xl border border-white/15 bg-white/[0.04] p-2 pl-6 shadow-[0_30px_90px_-30px_rgba(139,107,255,.6)] focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/25">
              <input value={sub} onChange={(e) => setSub(clean(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") open(); }}
                placeholder="play" aria-label="주소"
                className="min-w-0 flex-1 bg-transparent text-right text-2xl font-bold outline-none placeholder:text-white/25 md:text-4xl" />
              {/* 고른 끝주소 하나만 이어 붙여 보여준다 */}
              <span className="mr-4 shrink-0 text-2xl font-bold text-white/45 md:text-4xl">.{b}</span>
              <button onClick={open} disabled={!can}
                className="shrink-0 rounded-2xl bg-white px-6 py-4 text-base font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40 md:px-8">만들기</button>
            </div>

            {/* 끝주소 고르기: 완성될 주소 전체를 카드로 */}
            {d.bases.length > 1 && (
              <div className="mx-auto mt-4 grid max-w-xl gap-3" style={{ gridTemplateColumns: `repeat(${d.bases.length}, minmax(0, 1fr))` }}>
                {d.bases.map((x) => (
                  <button key={x} type="button" onClick={() => setBase(x)}
                    className={cx("relative rounded-2xl border px-4 py-3 text-center transition", b === x ? "border-accent bg-accent/15 ring-2 ring-accent/40" : "border-line bg-white/[0.03] hover:border-white/25")}>
                    {b === x && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-accent">✓</span>}
                    <span className="block truncate font-mono text-base font-bold">
                      <span className={b === x ? "text-white" : "text-white/50"}>{sub || "play"}</span><span className={b === x ? "text-accent" : "text-white/70"}>.{x}</span>
                    </span>
                  </button>
                ))}
              </div>
            )}


            {/* 남은 무료 주소: 얇은 막대 */}
            <div className="mx-auto mt-6 max-w-xs">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-accent to-[#c4b2ff] transition-all" style={{ width: `${Math.min(100, (d.used / d.limit) * 100)}%` }} /></div>
              <p className="mt-2 text-xs text-muted">무료 주소 <b className="text-white">{left}개</b> 남음</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl space-y-6 px-5 py-14">
        {d.servers.length === 0 ? (
          <div className="rounded-3xl border border-line bg-white/[0.03] p-10 text-center">
            <p className="text-lg font-bold">주소를 달 서버가 없어요</p>
            <Link href="/order" className="mt-5 inline-block rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-[#05060a]">구매하기</Link>
          </div>
        ) : d.servers.map((s) => <ServerCard key={s.id} s={s} reload={q.reload} />)}
      </section>
      <Modal open={picking} onClose={() => setPicking(false)} title={`${sub}.${b} 을(를) 어느 서버에 연결할까요?`}>
        <div className="grid gap-3 sm:grid-cols-2">
          {fit.map((x) => {
            const k = KINDS.find((y) => y.id === x.category);
            const going = busy === `new${x.id}`;
            return (
              <button key={x.id} disabled={!!busy} onClick={() => create(x.id)}
                className="group flex items-center gap-3 rounded-2xl border border-line bg-white/[0.03] p-3 text-left transition hover:-translate-y-0.5 hover:border-accent disabled:opacity-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {k && <img loading="lazy" decoding="async" src={`/img/thumb/${k.img}.webp`} alt="" className="h-12 w-14 rounded-xl object-cover" />}
                <span className="min-w-0 flex-1"><span className="block truncate font-bold">{x.name}</span><span className="block text-xs text-muted">{going ? "연결하는 중…" : k?.name ?? x.category}</span></span>
                <span className="text-muted transition group-hover:translate-x-1 group-hover:text-white">→</span>
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}

function ServerCard({ s, reload }: { s: Srv; reload: () => Promise<void> }) {
  const { busy, run } = useAction();
  const [checks, setChecks] = useState<Record<string, Check[]>>({});
  const [own, setOwn] = useState("");
  const k = KINDS.find((x) => x.id === s.category);
  const ownOk = /^([a-z0-9-]+\.)+[a-z]{2,}$/.test(own);
  const connect = () => run("own", async () => {
    await api(`/api/servers/${s.id}/domains`, { body: { type: "CUSTOM", name: own } });
    setOwn("");
    await reload();
  }, "추가했어요. 아래 DNS 설정을 넣어 주세요.");


  const verify = (dom: Dom) => run(`v${dom.id}`, async () => {
    const r = await api<{ domain: { verified: boolean }; checks: Check[] }>(`/api/servers/${s.id}/domains/${dom.id}`, { method: "POST" });
    setChecks((c) => ({ ...c, [dom.id]: r.checks }));
    if (r.domain.verified) toast.ok("연결됐어요!"); else toast.err(new Error("아직 DNS 가 안 바뀌었어요. 몇 분 뒤 다시 눌러 주세요."));
    await reload();
  });

  return (
    <article className="overflow-hidden rounded-3xl border border-line bg-white/[0.03]">
      <header className="flex flex-wrap items-center gap-4 p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {k && <img loading="lazy" decoding="async" src={`/img/thumb/${k.img}.webp`} alt="" className="h-14 w-16 rounded-xl object-cover" />}
        <div className="min-w-0 flex-1">
          <Link href={`/servers/${s.id}`} className="block truncate text-xl font-extrabold hover:text-accent">{s.name}</Link>
          <div className="mt-0.5 text-sm text-muted">{k?.name ?? s.category} · {KIND_LABEL[s.kind]}</div>
          {s.defaultAddress && <div className="mt-2 flex items-center gap-2 text-sm"><span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-muted">기본 주소</span><span className="font-mono font-bold">{s.defaultAddress}</span><Copy text={s.defaultAddress} /></div>}
        </div>
      </header>

      {s.domains.length > 0 && (
        <div className="space-y-3 border-t border-line px-6 py-5">
          {s.domains.map((dom) => (
            <div key={dom.id} className="rounded-2xl bg-white/[0.03] p-4">
              <div className="flex flex-wrap items-center gap-3">
                <i className={cx("h-2.5 w-2.5 rounded-full", dom.verified ? "bg-ok" : "bg-warn")} />
                <span className="font-mono text-lg font-bold">{dom.address}</span><Copy text={dom.address.replace(/^https:\/\//, "")} />
                <span className="text-xs text-muted">{dom.type === "SUBDOMAIN" ? "무료 주소" : dom.verified ? "내 도메인" : "내 도메인 · 연결 대기"}</span>
                <span className="ml-auto flex gap-3 text-sm">
                  {dom.type === "CUSTOM" && !dom.verified && <button className="font-semibold text-accent" disabled={busy === `v${dom.id}`} onClick={() => verify(dom)}>{busy === `v${dom.id}` ? "확인 중…" : "연결 확인"}</button>}
                  <button className="text-muted hover:text-bad" onClick={async () => { if (await ask.confirm(`${dom.hostname} 연결을 끊을까요?`)) void run("rm", async () => { await api(`/api/servers/${s.id}/domains/${dom.id}`, { method: "DELETE" }); await reload(); }); }}>끊기</button>
                </span>
              </div>
              {dom.records.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                  <p className="mb-2 text-xs text-muted">도메인 산 곳의 DNS 설정에 넣어 주세요.</p>
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="text-muted"><tr><th className="py-1 pr-3">종류</th><th className="py-1 pr-3">이름</th><th className="py-1 pr-3">값</th><th /></tr></thead>
                    <tbody>
                      {dom.records.map((r) => {
                        const c = checks[dom.id]?.find((x) => x.record.name === r.name && x.record.type === r.type);
                        return (
                          <tr key={r.type + r.name} className="border-t border-line">
                            <td className="py-2 pr-3 font-bold">{r.type}</td>
                            <td className="py-2 pr-3">{r.name} <Copy text={r.name} /></td>
                            <td className="py-2 pr-3">{r.value} <Copy text={r.value} /></td>
                            <td className="py-2">{c && (c.ok ? <span className="text-ok">✓</span> : <span className="text-warn" title={`지금: ${c.found}`}>✗</span>)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex gap-2 border-t border-line px-6 py-4">
        <input value={own} onChange={(e) => setOwn(e.target.value.toLowerCase().replace(/^https?:\/\//, "").replace(/[^a-z0-9.-]/g, ""))} onKeyDown={(e) => { if (e.key === "Enter" && ownOk) void connect(); }}
          placeholder="내 도메인 연결 (예: mc.mydomain.com)" spellCheck={false}
          className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 font-mono text-sm outline-none transition focus:border-accent" />
        <button disabled={!ownOk || busy === "own"} onClick={() => void connect()} className="shrink-0 rounded-full border border-line px-5 text-sm font-semibold transition hover:border-white/40 disabled:opacity-40">{busy === "own" ? "추가 중…" : "연결"}</button>
      </div>
    </article>
  );
}
