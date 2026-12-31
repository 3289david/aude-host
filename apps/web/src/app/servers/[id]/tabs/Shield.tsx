"use client";
import { useEffect, useState } from "react";
import { api, dt } from "@/lib/api";
import { Loading, useApi, useAction, cx, ask } from "@/components/ui";
import type { TabProps } from "../types";
import { REGIONS, COUNTRY_NAME } from "./countries";

type Settings = { blockCountries: string[]; allowCountries: string[] };
type Rule = { id: string; cidr: string; action: string; reason: string | null; source: string; expiresAt: string | null };
type Ev = { id: number; kind: string; ip: string | null; count: number; createdAt: string };
type D = {
  mode: string; label: string; settings: Settings; autoAttackUntil: string | null;
  protected: boolean; blocked24h: number; events: Ev[]; rules: Rule[]; emergency: boolean; gateways: { total: number; online: number };
};

const KIND: Record<string, string> = { blocked: "막음", banned: "자동 차단", rate_limited: "속도 제한", flood: "폭주", attack_start: "공격 감지", attack_end: "공격 끝", scan: "포트 스캔", failover: "게이트웨이 전환", link_saturated: "회선 포화" };
const box = "rounded-3xl border border-line bg-white/[0.02] p-4 md:p-6";

/** 서버 › 보안: 공격은 자동으로 막는다. 사용자가 고르는 건 나라 · IP 차단뿐 */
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
  const attack = autoOn || x.emergency;
  const search = q.trim();
  const shown = search
    ? REGIONS.flatMap((r) => r.countries).filter(([cc, n]) => n.includes(search) || cc.toLowerCase() === search.toLowerCase())
    : REGIONS.find((r) => r.id === region)!.countries;
  // 통째로 막은 지역은 한 칸으로 보여 준다
  const fullRegions = REGIONS.map((r) => ({ id: r.id, name: r.name, ccs: r.countries.map(([cc]) => cc).filter((cc) => cc !== "KR") })).filter((r) => r.ccs.every((cc) => st.blockCountries.includes(cc)));
  const single = st.blockCountries.filter((cc) => !fullRegions.some((r) => r.ccs.includes(cc)));

  return (
    <div className="space-y-5">
      {/* 상태 */}
      <section className={cx(box, "bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)]")}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/15 text-accent">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" /><path d="m8.8 12 2.2 2.2 4.2-4.4" strokeLinecap="round" /></svg>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold">Audefend</h2>
            <p className="mt-0.5 text-sm text-muted">{x.label}</p>
          </div>
          <div className="w-full sm:w-auto sm:text-right">
            <div className={cx("flex items-center gap-2 font-semibold sm:justify-end", attack ? "text-bad" : x.protected ? "text-ok" : priv ? "text-muted" : "text-warn")}>
              <i className={cx("h-2.5 w-2.5 rounded-full", attack ? "animate-pulse bg-bad" : x.protected ? "bg-ok" : priv ? "bg-white/40" : "animate-pulse bg-warn")} />
              {attack ? "공격 방어 중" : x.protected ? (x.mode === "AGENT" ? "공격받을 입구 없음" : "보호 중") : priv ? "IP 제한 꺼짐" : "방어막 준비 중"}
            </div>
            <div className="text-xs text-muted">{x.gateways.total > 0 && `방어 서버 ${x.gateways.online}/${x.gateways.total} · `}24시간 {x.blocked24h.toLocaleString()}번 막음</div>
          </div>
        </div>
      </section>

      {/* 나라 */}
      {net && !priv && (
        <section className={box}>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="min-w-0 flex-1 text-lg font-bold">나라 차단</h2>
          </div>

          {/* 막은 나라 */}
          <div className="mt-4 flex min-h-[44px] flex-wrap items-center gap-2 rounded-2xl border border-dashed border-line px-3 py-2">
            {st.blockCountries.length === 0
              ? <span className="px-1 text-sm text-muted">막은 나라가 없어요.</span>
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
            {st.blockCountries.length > 0 && can && <button onClick={() => void save({ blockCountries: [] }, "모두 풀었어요.")} className="ml-auto rounded-full border border-line px-4 py-2 text-xs font-semibold hover:border-white/40">모두 풀기</button>}
          </div>

          {/* 고르기 */}
          <div className="mt-4">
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

      {/* IP 차단: 마인크래프트는 게임 기본 IP 밴(ban-ip)을 쓴다 */}
      {s.category === "MINECRAFT" && !priv && <McIpBan serverId={s.id} can={can} />}
      {net && !(s.category === "MINECRAFT" && !priv) && (
        <section className={box}>
          <h2 className="text-lg font-bold">{priv ? "접속 허용 IP" : "IP 차단"}</h2>
          {priv && <p className="mt-1 text-sm text-muted">{x.protected ? "여기에 있는 곳에서만 연결할 수 있어요." : "지금은 IP 제한이 꺼져 있어서 비밀번호를 아는 사람은 연결할 수 있어요."}</p>}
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
                  {can && <button onClick={async () => { if (await ask.confirm(`${r.cidr} 을(를) 풀까요?`)) void run(r.id, async () => { await api(`/api/servers/${s.id}/shield`, { method: "DELETE", body: { ruleId: r.id } }); await d.reload(); }); }} className="shrink-0 rounded-full border border-line px-4 py-2 text-xs font-semibold hover:border-bad/60 hover:text-bad">풀기</button>}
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

/** 마인크래프트 IP 밴: 게임 안 /ban-ip 와 같은 목록 (banned-ips.json) */
function McIpBan({ serverId, can }: { serverId: string; can: boolean }) {
  const d = useApi<{ bannedIps: { ip: string; reason: string; created: string }[] }>(`/api/servers/${serverId}/mc/players`);
  const [ip, setIp] = useState("");
  const { busy, run } = useAction();
  const act = (action: "banIp" | "pardonIp", target: string, msg: string) => run(action + target, async () => {
    await api(`/api/servers/${serverId}/mc/players`, { body: { action, player: target } });
    if (action === "banIp") setIp("");
    await d.reload();
  }, msg);
  const list = d.data?.bannedIps ?? [];
  return (
    <section className={box}>
      <h2 className="text-lg font-bold">IP 밴</h2>
      {can && (
        <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (ip.trim()) void act("banIp", ip.trim(), "밴했어요."); }}>
          <input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="1.2.3.4" className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 font-mono text-sm outline-none focus:border-accent" />
          <button disabled={!ip.trim() || busy === "banIp" + ip.trim()} className="rounded-full bg-bad px-6 py-2.5 text-sm font-bold text-white disabled:opacity-40">밴</button>
        </form>
      )}
      {!d.data ? <p className="mt-4 text-sm text-muted">{d.error ? "서버가 켜져 있을 때 볼 수 있어요." : "불러오는 중…"}</p> : list.length === 0 ? <p className="mt-4 text-sm text-muted">밴한 IP 가 없어요.</p> : (
        <div className="mt-4 divide-y divide-line">
          {list.map((b) => (
            <div key={b.ip} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="font-mono">{b.ip}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted">{b.reason && b.reason !== "Banned by an operator." ? b.reason : ""}</span>
              {can && <button onClick={async () => { if (await ask.confirm(`${b.ip} 밴을 풀까요?`)) void act("pardonIp", b.ip, "풀었어요."); }} className="shrink-0 rounded-full border border-line px-4 py-2 text-xs font-semibold hover:border-bad/60 hover:text-bad">풀기</button>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
