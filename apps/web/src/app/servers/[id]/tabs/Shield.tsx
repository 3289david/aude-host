"use client";
import { useEffect, useState } from "react";
import { api, dt } from "@/lib/api";
import { Loading, useApi, useAction, cx, ask } from "@/components/ui";
import type { TabProps } from "../types";
import { REGIONS, COUNTRY_NAME } from "./countries";

type Settings = { blockCountries: string[]; allowCountries: string[]; underAttack: boolean; autoAttack: boolean };
type Rule = { id: string; cidr: string; action: string; reason: string | null; source: string; expiresAt: string | null };
type Ev = { id: number; kind: string; ip: string | null; count: number; createdAt: string };
type D = {
  mode: string; label: string; settings: Settings; autoAttackUntil: string | null;
  protected: boolean; blocked24h: number; events: Ev[]; rules: Rule[]; emergency: boolean;
};

const KIND: Record<string, string> = { blocked: "막음", banned: "자동 차단", rate_limited: "속도 제한", flood: "폭주", attack_start: "공격 감지", attack_end: "공격 끝", scan: "포트 스캔", failover: "게이트웨이 전환" };
const box = "rounded-3xl border border-line bg-white/[0.02] p-6";

function Switch({ on, disabled, onChange }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}
      className={cx("relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-40", on ? "bg-accent" : "bg-white/15")}>
      <i className={cx("absolute top-1 h-5 w-5 rounded-full bg-white transition-all", on ? "left-6" : "left-1")} />
    </button>
  );
}

/** 서버 › 보안: 공격 모드 · 나라 · IP 차단 · 기록 (한도는 우리가 정한다) */
export function Shield({ s }: TabProps) {
  const d = useApi<D>(`/api/servers/${s.id}/shield`);
  const [st, setSt] = useState<Settings | null>(null);
  const [ip, setIp] = useState("");
  const [region, setRegion] = useState(REGIONS[0]!.id);
  const [q, setQ] = useState("");
  const { busy, run } = useAction();
  useEffect(() => { if (d.data) setSt(d.data.settings); }, [d.data]);
  if (!d.data || !st) return <Loading error={d.error} />;
  const x = d.data;
  const priv = x.mode === "PRIVATE";
  const net = x.mode !== "AGENT";
  const can = s.permissions.settings;
  const save = (patch: Partial<Settings>, msg = "저장했어요. 1분 안에 적용돼요.") => run("save", async () => { const r = await api<{ settings: Settings }>(`/api/servers/${s.id}/shield`, { method: "PATCH", body: patch }); setSt(r.settings); await d.reload(); }, msg);
  const toggleCountry = (cc: string) => void save({ blockCountries: st.blockCountries.includes(cc) ? st.blockCountries.filter((c) => c !== cc) : [...st.blockCountries, cc] });
  const addRule = (action: "block" | "allow") => run("rule", async () => { await api(`/api/servers/${s.id}/shield`, { body: { cidr: ip.trim(), action } }); setIp(""); await d.reload(); }, action === "block" ? "막았어요." : "허용했어요.");

  const autoOn = !!x.autoAttackUntil;
  const attack = st.underAttack || autoOn || x.emergency;
  const search = q.trim();
  const shown = search
    ? REGIONS.flatMap((r) => r.countries).filter(([cc, n]) => n.includes(search) || cc.toLowerCase() === search.toLowerCase())
    : REGIONS.find((r) => r.id === region)!.countries;
  // 통째로 막은 지역은 한 칸으로 보여 준다
  const fullRegions = REGIONS.map((r) => ({ id: r.id, name: r.name, ccs: r.countries.map(([cc]) => cc).filter((cc) => cc !== "KR") })).filter((r) => r.ccs.every((cc) => st.blockCountries.includes(cc)));
  const single = st.blockCountries.filter((cc) => !fullRegions.some((r) => r.ccs.includes(cc)));
  const krOnly = st.allowCountries.length === 1 && st.allowCountries[0] === "KR";

  return (
    <div className="space-y-5">
      {/* 상태 */}
      <section className={cx(box, "bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)]")}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/15 text-accent">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" /><path d="m8.8 12 2.2 2.2 4.2-4.4" strokeLinecap="round" /></svg>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold">Aude Shield</h2>
            <p className="mt-0.5 text-sm text-muted">{x.label}</p>
          </div>
          <div className="text-right">
            <div className={cx("flex items-center justify-end gap-2 font-semibold", attack ? "text-bad" : x.protected ? "text-ok" : "text-warn")}>
              <i className={cx("h-2.5 w-2.5 rounded-full", attack ? "animate-pulse bg-bad" : x.protected ? "bg-ok" : "animate-pulse bg-warn")} />
              {attack ? "공격 방어 중" : x.protected ? "보호 중" : "연결 확인 중"}
            </div>
            <div className="text-xs text-muted">24시간 {x.blocked24h.toLocaleString()}번 막음</div>
          </div>
        </div>
      </section>

      {/* 공격 모드 */}
      {net && (
        <section className={cx(box, "space-y-4")}>
          <div className="flex flex-wrap items-center gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold">공격 모드</h2>
              {autoOn && !st.underAttack && <p className="mt-1 text-sm text-bad">공격이 감지돼 자동으로 켜졌어요 · {new Date(x.autoAttackUntil!).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })}까지</p>}
              {x.emergency && <p className="mt-1 text-sm text-bad">전체 긴급 방어 중이에요.</p>}
            </div>
            <button disabled={!can || busy === "save"} onClick={() => void save({ underAttack: !st.underAttack }, st.underAttack ? "공격 모드를 껐어요." : "공격 모드를 켰어요.")}
              className={cx("rounded-full px-6 py-3 text-sm font-bold transition hover:-translate-y-px disabled:opacity-40", st.underAttack ? "bg-bad text-white" : "bg-white text-[#05060a]")}>{st.underAttack ? "끄기" : "지금 켜기"}</button>
          </div>
          <div className="flex items-center gap-4 rounded-2xl bg-black/20 px-4 py-3">
            <span className="min-w-0 flex-1 text-sm font-semibold">공격이 오면 자동으로 켜기</span>
            <Switch on={st.autoAttack} disabled={!can || busy === "save"} onChange={(v) => void save({ autoAttack: v }, v ? "자동 공격 모드를 켰어요." : "자동 공격 모드를 껐어요.")} />
          </div>
        </section>
      )}

      {/* 나라 */}
      {net && !priv && (
        <section className={box}>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="min-w-0 flex-1 text-lg font-bold">나라 차단</h2>
            <div className="flex items-center gap-3 text-sm">
              <span className="text-muted">한국에서만 접속</span>
              <Switch on={krOnly} disabled={!can || busy === "save"} onChange={(v) => void save({ allowCountries: v ? ["KR"] : [] }, v ? "한국에서만 들어올 수 있어요." : "모든 나라에서 들어올 수 있어요.")} />
            </div>
          </div>

          {/* 막은 나라 */}
          <div className="mt-4 flex min-h-[44px] flex-wrap items-center gap-2 rounded-2xl border border-dashed border-line px-3 py-2">
            {st.blockCountries.length === 0
              ? <span className="px-1 text-sm text-muted">{krOnly ? "한국 밖에서는 모두 막혀요." : "막은 나라가 없어요."}</span>
              : <>
                {fullRegions.map((r) => (
                  <button key={r.id} disabled={!can} onClick={() => void save({ blockCountries: st.blockCountries.filter((cc) => !r.ccs.includes(cc)) }, `${r.name} 차단을 풀었어요.`)} className="group flex items-center gap-1.5 rounded-full bg-bad/20 py-1 pl-3 pr-2.5 text-sm font-semibold text-bad transition hover:bg-bad/30">
                    {r.name} 전체<span className="text-bad/60 group-hover:text-bad">×</span>
                  </button>
                ))}
                {single.map((cc) => (
                <button key={cc} disabled={!can} onClick={() => toggleCountry(cc)} className="group flex items-center gap-1.5 rounded-full bg-bad/15 py-1 pl-2 pr-2.5 text-sm text-bad transition hover:bg-bad/25">
                  <span className="rounded bg-bad/20 px-1 font-mono text-[10px] font-bold">{cc}</span>{COUNTRY_NAME[cc] ?? cc}<span className="text-bad/60 group-hover:text-bad">×</span>
                </button>
                ))}
              </>}
            {st.blockCountries.length > 0 && can && <button onClick={() => void save({ blockCountries: [] }, "모두 풀었어요.")} className="ml-auto px-2 text-xs text-muted hover:text-white">모두 풀기</button>}
          </div>

          {/* 고르기 */}
          <div className={cx("mt-4", krOnly && "pointer-events-none opacity-40")}>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1 rounded-2xl bg-white/[0.04] p-1">
                {REGIONS.map((r) => {
                  const n = r.countries.filter(([cc]) => st.blockCountries.includes(cc)).length;
                  return (
                    <button key={r.id} onClick={() => { setRegion(r.id); setQ(""); }} className={cx("rounded-xl px-3 py-1.5 text-sm font-semibold transition", !search && region === r.id ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>
                      {r.name}{n > 0 && <span className="ml-1 text-bad">{n}</span>}
                    </button>
                  );
                })}
              </div>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="나라 찾기" className="ml-auto w-40 rounded-xl border border-line bg-white/[0.04] px-3 py-2 text-sm outline-none focus:border-accent" />
            </div>
            {!search && (() => {
              const r = REGIONS.find((y) => y.id === region)!;
              const ccs = r.countries.map(([cc]) => cc).filter((cc) => cc !== "KR");
              const all = ccs.every((cc) => st.blockCountries.includes(cc));
              return (
                <div className="mt-3 flex items-center gap-3 rounded-2xl bg-black/20 px-4 py-2.5">
                  <span className="min-w-0 flex-1 text-sm"><b>{r.name}</b> <span className="text-muted">{ccs.length}개 나라{r.id === "asia" ? " · 한국 제외" : ""}</span></span>
                  <button disabled={!can || busy === "save"} onClick={() => void save({ blockCountries: all ? st.blockCountries.filter((cc) => !ccs.includes(cc)) : [...new Set([...st.blockCountries, ...ccs])] }, all ? `${r.name} 차단을 풀었어요.` : `${r.name} 전체를 막았어요.`)}
                    className={cx("rounded-full px-4 py-1.5 text-sm font-bold transition disabled:opacity-40", all ? "border border-line text-muted hover:text-white" : "bg-bad text-white")}>{all ? "지역 차단 풀기" : "지역 전체 막기"}</button>
                </div>
              );
            })()}
            <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {shown.map(([cc, n]) => {
                const on = st.blockCountries.includes(cc);
                return (
                  <button key={cc} disabled={!can || cc === "KR"} onClick={() => toggleCountry(cc)} title={cc === "KR" ? "한국은 막을 수 없어요" : undefined}
                    className={cx("flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-40", on ? "border-bad/50 bg-bad/10 text-bad" : "border-line text-white/80 hover:border-white/30 hover:text-white")}>
                    <span className={cx("w-6 shrink-0 font-mono text-[10px] font-bold", on ? "text-bad" : "text-muted")}>{cc}</span>
                    <span className="min-w-0 flex-1 truncate">{n}</span>
                    {on && <span className="text-[11px] font-bold">막음</span>}
                  </button>
                );
              })}
              {shown.length === 0 && <p className="col-span-full py-4 text-center text-sm text-muted">찾는 나라가 없어요.</p>}
            </div>
          </div>
        </section>
      )}

      {/* IP 차단 */}
      {net && (
        <section className={box}>
          <h2 className="text-lg font-bold">{priv ? "접속 허용 IP" : "IP 차단"}</h2>
          {can && (
            <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (ip.trim()) void addRule(priv ? "allow" : "block"); }}>
              <input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="1.2.3.4 또는 1.2.3.0/24" className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 font-mono text-sm outline-none focus:border-accent" />
              <button disabled={!ip.trim() || busy === "rule"} className={cx("rounded-full px-6 py-2.5 text-sm font-bold disabled:opacity-40", priv ? "bg-white text-[#05060a]" : "bg-bad text-white")}>{priv ? "허용" : "막기"}</button>
            </form>
          )}
          {x.rules.length === 0 ? <p className="mt-4 text-sm text-muted">아직 없어요.</p> : (
            <div className="mt-4 divide-y divide-line">
              {x.rules.map((r) => (
                <div key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
                  {r.action !== "block" && <span className="rounded-full bg-ok/15 px-2 py-0.5 text-xs font-bold text-ok">허용</span>}
                  <span className="font-mono">{r.cidr}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">{r.source === "auto" ? "자동 차단" : ""}{r.reason ? `${r.source === "auto" ? " · " : ""}${r.reason}` : ""}{r.expiresAt ? ` · ${dt(r.expiresAt)}까지` : ""}</span>
                  {can && <button onClick={async () => { if (await ask.confirm(`${r.cidr} 을(를) 풀까요?`)) void run(r.id, async () => { await api(`/api/servers/${s.id}/shield`, { method: "DELETE", body: { ruleId: r.id } }); await d.reload(); }); }} className="text-xs text-muted hover:text-bad">풀기</button>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 기록 */}
      <section className={box}>
        <h2 className="text-lg font-bold">막은 기록</h2>
        {x.events.length === 0 ? <p className="mt-3 text-sm text-muted">아직 없어요.</p> : (
          <div className="mt-4 divide-y divide-line">
            {x.events.map((e) => (
              <div key={e.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-24 shrink-0 text-xs text-muted">{dt(e.createdAt)}</span>
                <span className={cx("font-semibold", e.kind === "attack_start" && "text-bad")}>{KIND[e.kind] ?? e.kind}</span>
                {e.ip && <span className="font-mono text-xs text-muted">{e.ip}</span>}
                {e.count > 1 && <span className="ml-auto text-xs text-muted">×{e.count.toLocaleString()}</span>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
