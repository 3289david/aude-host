"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Loading, useApi, useAction, Copy, cx, ask } from "@/components/ui";

type Gw = { id: string; name: string; region: string | null; publicIp: string; role: string; enabled: boolean; online: boolean; lastSeenAt: string | null; stats: { ppsIn: number; ppsOut: number; bpsIn: number; bpsOut: number; conns: number; cpu: number; memPct: number; bans: number; version?: string } | null };
type Zone = { base: string; id: string; security: { securityLevel: string; underAttack: boolean; alwaysHttps: boolean; minTls: string; browserCheck: boolean; botFight: boolean | null } | null; error?: string };
type D = {
  gateways: Gw[]; edge: { host: string; ips: string[] }; cloudflare: { ready: boolean; tunnel: boolean; zones: Zone[] }; emergency: boolean; blocked24h: number;
  events: { id: number; serverId: string | null; gatewayId: string | null; kind: string; ip: string | null; count: number; createdAt: string }[];
  bans: { id: string; serverId: string | null; cidr: string; reason: string | null; source: string; expiresAt: string | null }[];
  modes: { mode: string; n: number }[];
};

const box = "rounded-3xl border border-line bg-white/[0.02] p-6";
const ghost = "rounded-full border border-line px-4 py-2 text-sm font-semibold text-muted transition hover:border-white/40 hover:text-white disabled:opacity-40";
const white = "rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40";
const fmtBps = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} Gbps` : b > 1e6 ? `${(b / 1e6).toFixed(1)} Mbps` : `${Math.round(b / 1e3)} Kbps`);
const MODE: Record<string, string> = { CLOUDFLARE: "Cloudflare", GATEWAY: "Gateway", AGENT: "Agent", PRIVATE: "비공개" };

/** 관리자: 게이트웨이 · Cloudflare · 긴급 방어 · 차단 · 기록 */
export function AdminShield() {
  const d = useApi<D>("/api/admin/shield");
  const { busy, run } = useAction();
  const [form, setForm] = useState({ name: "", publicIp: "", region: "", role: "gateway" });
  const [token, setToken] = useState<string | null>(null);
  const [block, setBlock] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  const x = d.data;
  const act = (body: Record<string, unknown>, msg?: string) => run(String(body.action), async () => {
    const r = await api<{ token?: string; errors?: string[]; hosts?: number }>("/api/admin/shield", { body });
    if (r.token) setToken(r.token);
    if (r.errors?.length) throw new Error(r.errors.join(" · "));
    await d.reload();
  }, msg);
  const online = x.gateways.filter((g) => g.role === "gateway" && g.online).length, total = x.gateways.filter((g) => g.role === "gateway").length;

  return (
    <div className="space-y-5">
      <Doctor onFixed={() => void d.reload()} />
      {/* 긴급 방어 */}
      <section className={cx(box, x.emergency && "border-bad/50 bg-bad/[0.06]")}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-extrabold">{x.emergency ? "🔴 긴급 방어 중" : "Audefend"}</h2>
            <p className="mt-1 text-sm text-muted">게이트웨이 {online}/{total} 온라인 · 24시간 {x.blocked24h.toLocaleString()}번 막음 · {x.modes.map((m) => `${MODE[m.mode] ?? m.mode} ${m.n}`).join(" · ")}</p>
          </div>
          <button disabled={busy === "emergency"} onClick={async () => { if (await ask.confirm(x.emergency ? "긴급 방어를 끌까요?" : "모든 서비스를 공격 모드로 바꾸고 Cloudflare Under Attack 을 켤까요?", { danger: !x.emergency })) void act({ action: "emergency", on: !x.emergency }, x.emergency ? "긴급 방어를 껐어요." : "긴급 방어를 켰어요."); }}
            className={cx("rounded-full px-6 py-3 text-sm font-bold", x.emergency ? "bg-white text-[#05060a]" : "bg-bad text-white")}>{x.emergency ? "긴급 방어 끄기" : "긴급 방어 켜기"}</button>
        </div>
      </section>

      {/* 게이트웨이 */}
      <section className={box}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">게이트웨이 · 웹 Shield</h2>
            <p className="mt-1 text-sm text-muted">손님 주소는 모두 <code className="font-mono">{x.edge.host}</code> 로 모이고, 그 DNS 는 살아 있는 게이트웨이만 가리켜요: <span className="font-mono">{x.edge.ips.join(", ") || "없음"}</span></p>
          </div>
          <button disabled={!x.cloudflare.ready || busy === "edge"} onClick={() => void act({ action: "edge" }, "엣지 DNS 를 맞추고 예전 주소를 옮겼어요.")} className={ghost}>엣지 DNS 맞추기</button>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {x.gateways.map((g) => (
            <div key={g.id} className="rounded-2xl border border-line p-4">
              <div className="flex items-center gap-2">
                <i className={cx("h-2.5 w-2.5 rounded-full", g.online ? "bg-ok" : "bg-bad")} />
                <b>{g.name}</b><span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">{g.role === "web" ? "웹 Shield" : "Gateway"}</span>
                <span className="font-mono text-xs text-muted">{g.publicIp}</span>
                <span className="ml-auto text-xs text-muted">{g.lastSeenAt ? dt(g.lastSeenAt) : "아직 연결 안 됨"}</span>
              </div>
              {g.stats && (
                <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                  {[["들어옴", `${g.stats.ppsIn.toLocaleString()} pps`, fmtBps(g.stats.bpsIn)], ["연결", g.stats.conns.toLocaleString(), `차단 ${g.stats.bans}`], ["CPU · 메모리", `${g.stats.cpu}%`, `${g.stats.memPct}%`]].map(([a, b, c]) => (
                    <div key={a} className="rounded-xl bg-white/[0.04] py-2"><div className="text-muted">{a}</div><div className="font-bold">{b}</div><div className="text-muted">{c}</div></div>
                  ))}
                </div>
              )}
              <div className="mt-3 flex gap-2 text-xs">
                <button onClick={() => void act({ action: "toggleGateway", id: g.id, enabled: !g.enabled })} className={ghost}>{g.enabled ? "끄기" : "켜기"}</button>
                <button onClick={async () => { if (await ask.confirm(`${g.name} 을(를) 지울까요? 엣지 DNS 에서도 빠져요.`)) void act({ action: "deleteGateway", id: g.id }, "지웠어요."); }} className="rounded-full px-3 py-2 text-muted hover:text-bad">지우기</button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5 grid gap-2 border-t border-line pt-5 sm:grid-cols-[1fr_1fr_120px_140px_auto]">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="이름 (예: Gateway 1)" className="rounded-full border border-line bg-white/[0.03] px-4 py-2.5 text-sm outline-none focus:border-accent" />
          <input value={form.publicIp} onChange={(e) => setForm({ ...form, publicIp: e.target.value })} placeholder="공인 IP" className="rounded-full border border-line bg-white/[0.03] px-4 py-2.5 font-mono text-sm outline-none focus:border-accent" />
          <input value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} placeholder="지역" className="rounded-full border border-line bg-white/[0.03] px-4 py-2.5 text-sm outline-none focus:border-accent" />
          <div className="flex rounded-full bg-white/[0.05] p-0.5 text-xs font-semibold">{(["gateway", "web"] as const).map((r) => <button key={r} onClick={() => setForm({ ...form, role: r })} className={cx("flex-1 rounded-full py-2", form.role === r ? "bg-white text-[#05060a]" : "text-muted")}>{r === "gateway" ? "Gateway" : "웹 Shield"}</button>)}</div>
          <button disabled={!form.name || !form.publicIp || busy === "createGateway"} onClick={() => void act({ action: "createGateway", ...form, region: form.region || undefined }, "추가했어요. 토큰을 에이전트에 넣어 주세요.")} className={white}>추가</button>
        </div>
        {token && (
          <div className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
            <div className="font-semibold text-warn">에이전트 토큰 · 지금만 보여요</div>
            <div className="mt-2 flex items-center gap-3"><code className="min-w-0 flex-1 break-all font-mono text-xs">SHIELD_TOKEN={token}</code><Copy text={token} /></div>
            <p className="mt-2 text-xs text-muted">설치 방법은 저장소의 apps/shield-agent/README.md 를 보세요.</p>
          </div>
        )}
      </section>

      {/* Cloudflare */}
      <section className={box}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1"><h2 className="text-lg font-bold">Cloudflare (무료 플랜)</h2><p className="mt-1 text-sm text-muted">DNS · 프록시 · DDoS · Bot Fight · Rate Limit 1개 · Tunnel. 고객별 규칙은 웹 Shield 에서 적용해요.</p></div>
          <button disabled={!x.cloudflare.ready || busy === "baseline"} onClick={() => void act({ action: "baseline" }, "권장 설정을 적용했어요.")} className={ghost}>권장 설정 적용</button>
          {x.cloudflare.tunnel && <button disabled={!x.cloudflare.tunnel || busy === "tunnel"} onClick={() => void act({ action: "tunnel" }, "Tunnel 경로를 맞췄어요.")} className={ghost}>Tunnel 동기화</button>}
        </div>
        {!x.cloudflare.ready ? <p className="mt-4 text-sm text-warn">CF_API_TOKEN 을 넣으면 연결돼요.</p> : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {x.cloudflare.zones.map((z) => (
              <div key={z.base} className="rounded-2xl border border-line p-4 text-sm">
                <b className="font-mono">{z.base}</b>
                {z.security ? (
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                    {[["보안 수준", z.security.securityLevel], ["Under Attack", z.security.underAttack ? "켜짐" : "꺼짐"], ["HTTPS 강제", z.security.alwaysHttps ? "켜짐" : "꺼짐"], ["최소 TLS", z.security.minTls], ["브라우저 검사", z.security.browserCheck ? "켜짐" : "꺼짐"], ["Bot Fight", z.security.botFight === null ? "-" : z.security.botFight ? "켜짐" : "꺼짐"]].map(([k, v]) => <span key={k} className="rounded-full bg-white/[0.05] px-2.5 py-1"><span className="text-muted">{k}</span> {v}</span>)}
                  </div>
                ) : <p className="mt-2 text-xs text-bad">{z.error}</p>}
              </div>
            ))}
          </div>
        )}
        {!x.cloudflare.tunnel && x.cloudflare.ready && <p className="mt-3 text-xs text-muted">웹은 포트포워딩으로 이 서버가 직접 받아요. (.env 의 WEB_DIRECT=1)</p>}
      </section>

      {/* 차단 */}
      <section className={box}>
        <h2 className="text-lg font-bold">차단 목록</h2>
        <div className="mt-4 flex gap-2">
          <input value={block} onChange={(e) => setBlock(e.target.value)} placeholder="모든 서비스에서 막을 IP · 대역" className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 font-mono text-sm outline-none focus:border-accent" />
          <button disabled={!block.trim()} onClick={() => void act({ action: "globalBlock", cidr: block.trim() }, "막았어요.").then(() => setBlock(""))} className="rounded-full bg-bad px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40">전체 차단</button>
        </div>
        <div className="mt-4 max-h-80 divide-y divide-line overflow-y-auto">
          {x.bans.length === 0 ? <p className="py-3 text-sm text-muted">없어요.</p> : x.bans.map((b) => (
            <div key={b.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="font-mono">{b.cidr}</span>
              <span className="text-xs text-muted">{b.serverId ? "서비스" : "전체"} · {b.source === "auto" ? "자동" : "수동"}{b.reason ? ` · ${b.reason}` : ""}{b.expiresAt ? ` · ${dt(b.expiresAt)}까지` : ""}</span>
              <button onClick={() => void act({ action: "unban", ruleId: b.id }, "풀었어요.")} className="ml-auto text-xs text-muted hover:text-white">풀기</button>
            </div>
          ))}
        </div>
      </section>

      {/* 기록 */}
      <section className={box}>
        <h2 className="text-lg font-bold">최근 기록</h2>
        <div className="mt-4 max-h-96 divide-y divide-line overflow-y-auto">
          {x.events.length === 0 ? <p className="py-3 text-sm text-muted">조용해요.</p> : x.events.map((e) => (
            <div key={e.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-28 shrink-0 text-xs text-muted">{dt(e.createdAt)}</span>
              <span className="font-semibold">{e.kind}</span>
              {e.ip && <span className="font-mono text-xs text-muted">{e.ip}</span>}
              {e.serverId && <a href={`/servers/${e.serverId}?tab=shield`} className="text-xs text-accent hover:underline">서비스</a>}
              {e.count > 1 && <span className="ml-auto text-xs text-muted">×{e.count.toLocaleString()}</span>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

type Check = { id: string; title: string; status: "ok" | "warn" | "fail" | "skip"; detail: string; fix?: string; action?: string };
const DOT: Record<Check["status"], string> = { ok: "bg-ok", warn: "bg-warn", fail: "bg-bad", skip: "bg-white/25" };
const FIX: Record<string, string> = { edge: "엣지 DNS 맞추기", tunnelDns: "웹 주소를 Tunnel 로", baseline: "권장 설정 적용", migrate: "예전 주소 옮기기" };

/** 점검: 방어가 실제로 작동하는지 (공개 DNS · 게이트웨이 · 터널 · Tunnel) */
function Doctor({ onFixed }: { onFixed: () => void }) {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const { busy, run } = useAction();
  const check = () => run("doctor", async () => { setChecks((await api<{ checks: Check[] }>("/api/admin/shield?doctor=1")).checks); });
  const fix = (action: string) => run(action, async () => { await api("/api/admin/shield", { body: { action } }); onFixed(); await new Promise((r) => setTimeout(r, 1500)); setChecks((await api<{ checks: Check[] }>("/api/admin/shield?doctor=1")).checks); }, "고쳤어요. 다시 점검했어요.");
  const bad = checks?.filter((c) => c.status === "fail").length ?? 0, warn = checks?.filter((c) => c.status === "warn").length ?? 0;
  return (
    <section className={cx(box, checks && (bad ? "border-bad/40" : warn ? "border-warn/40" : "border-ok/40"))}>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">점검</h2>
          <p className="mt-1 text-sm text-muted">{!checks ? "방어가 실제로 작동하는지 공개 DNS 와 게이트웨이 상태로 확인해요." : bad ? `고칠 곳 ${bad}개` + (warn ? ` · 확인할 곳 ${warn}개` : "") : warn ? `확인할 곳 ${warn}개` : "모두 정상이에요."}</p>
        </div>
        <button disabled={busy === "doctor"} onClick={() => void check()} className={white}>{busy === "doctor" ? "점검 중…" : checks ? "다시 점검" : "점검하기"}</button>
      </div>
      {checks && (
        <div className="mt-4 divide-y divide-line">
          {[...checks].sort((a, b) => "fail warn ok skip".indexOf(a.status) - "fail warn ok skip".indexOf(b.status)).map((c) => (
            <div key={c.id} className="flex flex-wrap items-start gap-3 py-3">
              <i className={cx("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", DOT[c.status])} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">{c.title}</div>
                <div className="mt-0.5 break-words text-sm text-muted">{c.detail}</div>
                {c.fix && c.status !== "ok" && <div className="mt-1 text-xs text-white/70">{c.fix}</div>}
              </div>
              {c.action && c.status !== "ok" && <button disabled={!!busy} onClick={() => void fix(c.action!)} className={ghost}>{busy === c.action ? "고치는 중…" : FIX[c.action] ?? "고치기"}</button>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
