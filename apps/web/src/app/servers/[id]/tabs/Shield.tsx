"use client";
import { useEffect, useState } from "react";
import { api, dt } from "@/lib/api";
import { Loading, useApi, useAction, cx, ask } from "@/components/ui";
import type { TabProps } from "../types";

type Settings = { connPerIp: number; newConnPerSec: number; udpPps: number; webRpm: number; blockCountries: string[]; allowCountries: string[]; underAttack: boolean; autoBan: boolean; autoBanMinutes: number };
type Rule = { id: string; cidr: string; action: string; reason: string | null; source: string; expiresAt: string | null };
type Ev = { id: number; kind: string; ip: string | null; count: number; createdAt: string };
type D = {
  mode: string; profile: string; label: string; settings: Settings; ports: { publicPort: number; proto: string }[];
  gateway: { name: string; region: string | null; online: boolean; ip: string } | null;
  protected: boolean; blocked24h: number; events: Ev[]; rules: Rule[]; emergency: boolean;
};

const MODE: Record<string, string> = { CLOUDFLARE: "Cloudflare", GATEWAY: "Gateway", AGENT: "Agent", PRIVATE: "비공개" };
const KIND: Record<string, string> = { blocked: "막음", banned: "자동 차단", rate_limited: "속도 제한", flood: "폭주", attack_start: "공격 시작", attack_end: "공격 끝", scan: "포트 스캔", failover: "게이트웨이 전환" };
const COUNTRIES: [string, string][] = [["KR", "한국"], ["CN", "중국"], ["RU", "러시아"], ["US", "미국"], ["JP", "일본"], ["VN", "베트남"], ["BR", "브라질"], ["IN", "인도"], ["ID", "인도네시아"], ["TR", "튀르키예"], ["UA", "우크라이나"], ["DE", "독일"]];
const box = "rounded-3xl border border-line bg-white/[0.02] p-6";
const ghost = "rounded-full border border-line px-4 py-2 text-sm font-semibold text-muted transition hover:border-white/40 hover:text-white disabled:opacity-40";

/** 서버 › 설정 › 보안: 보호 방식 · 공격 모드 · 한도 · IP/나라 규칙 · 기록 */
export function Shield({ s }: TabProps) {
  const d = useApi<D>(`/api/servers/${s.id}/shield`);
  const [st, setSt] = useState<Settings | null>(null);
  const [ip, setIp] = useState("");
  const { busy, run } = useAction();
  useEffect(() => { if (d.data) setSt(d.data.settings); }, [d.data]);
  if (!d.data || !st) return <Loading error={d.error} />;
  const x = d.data;
  const web = x.mode === "CLOUDFLARE";
  const gw = x.mode === "GATEWAY" || x.mode === "PRIVATE";
  const can = s.permissions.settings;
  const save = (patch: Partial<Settings>, msg = "저장했어요. 1분 안에 적용돼요.") => run("save", async () => { const r = await api<{ settings: Settings }>(`/api/servers/${s.id}/shield`, { method: "PATCH", body: patch }); setSt(r.settings); }, msg);
  const toggleCountry = (list: "blockCountries" | "allowCountries", cc: string) => {
    const cur = st[list];
    void save({ [list]: cur.includes(cc) ? cur.filter((c) => c !== cc) : [...cur, cc] });
  };
  const addRule = (action: "block" | "allow") => run("rule", async () => { await api(`/api/servers/${s.id}/shield`, { body: { cidr: ip.trim(), action } }); setIp(""); await d.reload(); }, action === "block" ? "막았어요." : "허용했어요.");

  return (
    <div className="space-y-5">
      {/* 상태 */}
      <section className={cx(box, "bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)]")}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10 text-3xl">🛡️</div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2"><h2 className="text-xl font-extrabold">Aude Shield</h2><span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-bold text-accent">{MODE[x.mode] ?? x.mode}</span></div>
            <p className="mt-0.5 text-sm text-muted">{x.label}</p>
          </div>
          <div className="text-right">
            <div className={cx("flex items-center justify-end gap-2 font-semibold", x.protected ? "text-ok" : "text-warn")}><i className={cx("h-2.5 w-2.5 rounded-full", x.protected ? "bg-ok" : "animate-pulse bg-warn")} />{x.protected ? "보호 중" : "게이트웨이 연결 확인 중"}</div>
            <div className="text-xs text-muted">24시간 {x.blocked24h.toLocaleString()}번 막음</div>
          </div>
        </div>
        {x.gateway && <div className="mt-4 rounded-2xl bg-black/20 px-4 py-3 text-sm text-muted">게이트웨이 <b className="text-white">{x.gateway.name}</b>{x.gateway.region ? ` · ${x.gateway.region}` : ""} · <span className={x.gateway.online ? "text-ok" : "text-bad"}>{x.gateway.online ? "온라인" : "오프라인"}</span>{x.ports.length > 0 && ` · 포트 ${x.ports.map((p) => p.publicPort).join(", ")}`}</div>}
        {x.emergency && <div className="mt-3 rounded-2xl border border-bad/40 bg-bad/10 px-4 py-2.5 text-sm text-bad">지금 전체 긴급 방어 중이라 한도가 자동으로 낮아져 있어요.</div>}
      </section>

      {/* 공격 모드 */}
      {x.mode !== "AGENT" && (
        <section className={box}>
          <div className="flex flex-wrap items-center gap-4">
            <div className="min-w-0 flex-1"><h2 className="text-lg font-bold">공격 모드</h2><p className="mt-1 text-sm text-muted">공격을 받을 때 켜요. 한도를 4분의 1로 줄여 버텨요.</p></div>
            <button disabled={!can || busy === "save"} onClick={() => void save({ underAttack: !st.underAttack }, st.underAttack ? "공격 모드를 껐어요." : "공격 모드를 켰어요.")}
              className={cx("rounded-full px-6 py-3 text-sm font-bold transition hover:-translate-y-px disabled:opacity-40", st.underAttack ? "bg-bad text-white" : "bg-white text-[#05060a]")}>{st.underAttack ? "🔴 켜져 있어요 · 끄기" : "공격 모드 켜기"}</button>
          </div>
        </section>
      )}

      {/* 한도 */}
      {(web || gw) && (
        <section className={box}>
          <h2 className="text-lg font-bold">한도</h2>
          <p className="mt-1 text-sm text-muted">IP 하나가 넘을 수 없는 선이에요. 넘으면 막고, 계속 넘으면 잠깐 차단해요.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {(web
              ? [["webRpm", "1분 요청 수", 10, 100000]]
              : [["connPerIp", "동시 연결 수", 1, 500], ["newConnPerSec", "1초 새 연결 수", 1, 500], ["udpPps", "1초 UDP 패킷 수", 50, 100000]]
            ).map(([k, label, min, max]) => (
              <label key={k as string} className="flex items-center gap-4 rounded-2xl border border-line px-4 py-3">
                <span className="min-w-0 flex-1 font-semibold">{label}</span>
                <input type="number" min={min as number} max={max as number} disabled={!can} defaultValue={st[k as keyof Settings] as number} key={String(st[k as keyof Settings])}
                  onBlur={(e) => { const n = Number(e.target.value); if (n && n !== st[k as keyof Settings]) void save({ [k as string]: n }); }}
                  onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                  className="w-28 rounded-xl border border-line bg-white/[0.04] px-3 py-2 text-center outline-none focus:border-accent" />
              </label>
            ))}
            <label className="flex items-center gap-4 rounded-2xl border border-line px-4 py-3">
              <span className="min-w-0 flex-1"><span className="block font-semibold">자동 차단</span><span className="text-xs text-muted">{st.autoBanMinutes}분 동안</span></span>
              <input type="checkbox" disabled={!can} checked={st.autoBan} onChange={(e) => void save({ autoBan: e.target.checked })} className="h-5 w-5 accent-[#8b6bff]" />
            </label>
          </div>
        </section>
      )}

      {/* 나라 */}
      {(web || gw) && (
        <section className={box}>
          <h2 className="text-lg font-bold">나라</h2>
          <p className="mt-1 text-sm text-muted">누르면 그 나라를 막아요. {st.allowCountries.length > 0 && <b className="text-warn">허용한 나라만 들어올 수 있어요.</b>}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {COUNTRIES.map(([cc, n]) => {
              const blocked = st.blockCountries.includes(cc), allowed = st.allowCountries.includes(cc);
              return <button key={cc} disabled={!can} onClick={() => toggleCountry("blockCountries", cc)} className={cx("rounded-full border px-3 py-1.5 text-sm transition", blocked ? "border-bad/60 bg-bad/15 text-bad" : allowed ? "border-ok/60 bg-ok/10 text-ok" : "border-line text-muted hover:text-white")}>{blocked ? "⛔ " : ""}{n}</button>;
            })}
          </div>
          <button disabled={!can} onClick={() => void save({ allowCountries: st.allowCountries.includes("KR") && st.allowCountries.length === 1 ? [] : ["KR"] })} className={cx(ghost, "mt-4")}>{st.allowCountries.length ? "모든 나라 허용으로" : "🇰🇷 한국에서만 들어오게"}</button>
        </section>
      )}

      {/* IP 규칙 */}
      {x.mode !== "AGENT" && (
        <section className={box}>
          <h2 className="text-lg font-bold">IP 차단 · 허용</h2>
          {x.mode === "PRIVATE" && <p className="mt-1 text-sm text-warn">DB 는 허용한 IP 만 들어올 수 있어요.</p>}
          {can && (
            <div className="mt-4 flex flex-wrap gap-2">
              <input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="1.2.3.4 또는 1.2.3.0/24" className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 font-mono text-sm outline-none focus:border-accent" />
              <button disabled={!ip.trim() || busy === "rule"} onClick={() => void addRule("block")} className="rounded-full bg-bad px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40">막기</button>
              <button disabled={!ip.trim() || busy === "rule"} onClick={() => void addRule("allow")} className={ghost}>허용</button>
            </div>
          )}
          {x.rules.length === 0 ? <p className="mt-4 text-sm text-muted">아직 없어요.</p> : (
            <div className="mt-4 divide-y divide-line">
              {x.rules.map((r) => (
                <div key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className={cx("rounded-full px-2 py-0.5 text-xs font-bold", r.action === "block" ? "bg-bad/15 text-bad" : "bg-ok/15 text-ok")}>{r.action === "block" ? "차단" : "허용"}</span>
                  <span className="font-mono">{r.cidr}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted">{r.source === "auto" ? "자동 · " : ""}{r.reason ?? ""}{r.expiresAt ? ` · ${dt(r.expiresAt)}까지` : ""}</span>
                  {can && <button onClick={async () => { if (await ask.confirm(`${r.cidr} 규칙을 지울까요?`)) void run(r.id, async () => { await api(`/api/servers/${s.id}/shield`, { method: "DELETE", body: { ruleId: r.id } }); await d.reload(); }); }} className="text-xs text-muted hover:text-bad">지우기</button>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 기록 */}
      <section className={box}>
        <h2 className="text-lg font-bold">막은 기록</h2>
        {x.events.length === 0 ? <p className="mt-3 text-sm text-muted">아직 없어요. 조용해요.</p> : (
          <div className="mt-4 divide-y divide-line">
            {x.events.map((e) => (
              <div key={e.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-24 shrink-0 text-xs text-muted">{dt(e.createdAt)}</span>
                <span className="font-semibold">{KIND[e.kind] ?? e.kind}</span>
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
