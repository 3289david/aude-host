"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, dt } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, Copy, Select, Sparkline, Toggle, toast, useApi, useAction, ask, cx } from "@/components/ui";
import type { CareData } from "./Care";
import type { Zone } from "./DomainView";

type Day = { requests: number; cached: number; threats: number; visitors: number };
const card = "rounded-3xl border border-line bg-white/[0.02] p-6";
/** 점검에서 빠진 것을 고치는 곳 */
const FIX: Record<string, string> = { dnssec: "security", https: "https", ip: "dns" };
const Step = ({ n, title, text, children }: { n: number; title: string; text: string; children: React.ReactNode }) => (
  <li className="flex gap-4"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/25 text-sm font-extrabold text-[#cbbcff]">{n}</span><div className="min-w-0 flex-1"><h3 className="font-bold">{title}</h3><p className="mb-3 mt-0.5 text-sm text-muted">{text}</p>{children}</div></li>
);

/** 도메인 첫 화면: 연결 전에는 할 일, 연결된 뒤에는 방문 · 점검 · 빠른 설정 */
export function Overview({ z, reload, home }: { z: Zone; reload: () => Promise<unknown>; home: string }) {
  const router = useRouter(), { busy, run } = useAction(), live = z.status === "ACTIVE", base = `/api/zones/${z.id}`;
  const wss = useApi<{ id: string; name: string }[]>("/api/workspaces"), st = useApi<{ days: Day[] }>(live ? `${base}/analytics` : null), care = useApi<CareData>(live ? `${base}/care` : null), set = useApi<{ settings: Record<string, unknown> }>(live ? `${base}/settings` : null);
  const days = st.data?.days ?? [], sum = (k: keyof Day) => days.reduce((a, d) => a + d[k], 0), req = sum("requests"), m = z.extras.monitor, to = (t: string) => `/domains/${z.id}?tab=${t}`;
  const c = care.data, pass = c?.checks.filter((x) => x.ok).length ?? 0, bad = c?.checks.filter((x) => !x.ok) ?? [];
  const change = (k: string, body: Record<string, unknown>, ok: string) => run(k, async () => { await api(`${base}/settings`, { method: "PATCH", body }); await set.reload(); }, ok);
  const check = () => run("chk", async () => { const r = await api<Zone>(base, { method: "POST" }); await reload(); toast.ok(r.status === "ACTIVE" ? "연결됐어요." : "아직이에요. 조금 뒤에 다시 확인해 주세요."); });
  return (
    <>
      {z.status === "REGISTERING" && <section className="rounded-3xl border border-accent/40 bg-accent/10 p-6"><h2 className="text-lg font-bold">도메인을 등록하고 있어요</h2><p className="mt-1 text-sm text-white/75">1~2 영업일 안에 끝나고, 메일로 알려 드려요.</p></section>}
      {!live && !z.purchased && !z.verifiedAt && <section className={cx(card, "flex flex-wrap items-center justify-between gap-5 border-warn/40")}><div><h2 className="text-xl font-extrabold">먼저 도메인의 주인인지 확인해 주세요</h2><p className="mt-1 text-muted">확인해야 DNS와 네임서버를 연결할 수 있어요.</p></div><Button loading={busy === "vf"} onClick={() => void run("vf", async () => { const r = await api<{ claimId: string }>("/api/zones", { body: { name: z.name, workspaceId: z.workspaceId } }); navTo(router, `/domains/connect/${r.claimId}`); })}>소유 확인하기</Button></section>}
      {!live && z.status !== "REGISTERING" && (z.purchased || z.verifiedAt) && (
        <section className={card}>
          <h2 className="text-xl font-extrabold">{z.purchased ? "주소가 퍼지고 있어요" : "세 단계면 연결돼요"}</h2>
          <ol className="mt-6 space-y-6">
            {!z.purchased && <Step n={1} title="쓰던 DNS 레코드를 가져와요" text="사이트와 메일이 끊기지 않게 먼저 해 주세요."><Link href={to("dns")} className="inline-block rounded-full border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-white/40">레코드 가져오기</Link></Step>}
            {!z.purchased && (
              <Step n={2} title="도메인을 산 곳에서 네임서버를 바꿔요" text="원래 있던 주소는 지우고 이 두 개만 넣어요.">
                <div className="grid gap-2 sm:grid-cols-2">{z.nameServers.map((ns) => <div key={ns} className="flex items-center gap-3 rounded-xl bg-black/40 px-4 py-3 font-mono text-sm"><span className="min-w-0 flex-1 truncate">{ns}</span><Copy text={ns} /></div>)}{!z.nameServers.length && <p className="text-sm text-muted">네임서버를 준비하고 있어요.</p>}</div>
              </Step>
            )}
            <Step n={z.purchased ? 1 : 3} title="연결을 확인해요" text="하루까지 걸릴 수 있어요. 연결되면 자동으로 바뀌어요."><Button loading={busy === "chk"} onClick={() => void check()}>지금 확인</Button></Step>
          </ol>
        </section>
      )}

      {live && (
        <>
          <section className={cx(card, "relative overflow-hidden !p-0")}>
            <div className="grid grid-cols-2 gap-y-5 p-6 md:grid-cols-4">
              {[["방문자", sum("visitors").toLocaleString()], ["요청", req.toLocaleString()], ["캐시로 보낸 비율", req ? `${Math.round((sum("cached") / req) * 100)}%` : "-"], ["막은 위협", sum("threats").toLocaleString()]].map(([l, v]) => (
                <div key={l}><div className="text-sm text-muted">{l}</div><div className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight">{st.data ? v : st.error ? "-" : <span className="skeleton inline-block h-7 w-16 !rounded-lg" />}</div></div>
              ))}
            </div>
            {days.length > 1 && <Link href={to("analytics")} aria-label="통계 자세히 보기" className="block h-[90px]"><Sparkline points={days.map((d) => d.requests)} height={90} /></Link>}
            <div className="border-t border-line px-6 py-3 text-xs text-muted">최근 7일</div>
          </section>

          <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
            <section className={card}>
              <div className="flex items-center gap-5">
                <svg viewBox="0 0 40 40" className="h-20 w-20 shrink-0 -rotate-90" role="img" aria-label={c ? `점검 ${c.checks.length}개 중 ${pass}개 통과` : "점검 중"}>
                  <circle cx="20" cy="20" r="16" fill="none" stroke="var(--color-line)" strokeWidth="5" />
                  {c && pass > 0 && <circle cx="20" cy="20" r="16" fill="none" stroke={bad.length > 3 ? "var(--color-warn)" : "var(--color-ok)"} strokeWidth="5" strokeLinecap="round" pathLength={100} strokeDasharray={`${(pass / c.checks.length) * 100} 100`} />}
                </svg>
                <div><h2 className="text-lg font-bold">보호 점검</h2><p className="text-sm text-muted">{care.error ? "확인하지 못했어요." : !c ? "확인하고 있어요." : bad.length ? `${bad.length}가지를 더 켤 수 있어요.` : "모두 켜져 있어요."}</p></div>
              </div>
              {bad.length > 0 && (
                <ul className="mt-5 divide-y divide-line border-t border-line">
                  {bad.slice(0, 4).map((x) => <li key={x.id}><Link href={to(FIX[x.id] ?? "care")} className="group flex items-center gap-3 py-3 text-sm"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-warn/20 text-[11px] font-bold text-warn">!</span><span className="min-w-0 flex-1">{x.fix}</span><span className="text-muted transition group-hover:translate-x-0.5 group-hover:text-white">→</span></Link></li>)}
                </ul>
              )}
            </section>
            <section className={cx(card, "space-y-5")}>
              <h2 className="text-lg font-bold">빠른 설정</h2>
              <Toggle checked={set.data?.settings.security_level === "under_attack"} onChange={(v) => void change("ua", { kind: "underAttack", on: v }, v ? "공격 대응 모드를 켰어요." : "공격 대응 모드를 껐어요.")} label="공격 대응 모드" />
              <Toggle checked={set.data?.settings.development_mode === "on"} onChange={(v) => void change("dev", { kind: "setting", key: "development_mode", value: v ? "on" : "off" }, v ? "세 시간 동안 캐시를 쓰지 않아요." : "캐시를 다시 써요.")} label="개발 모드 (캐시 끄기)" />
              <Toggle checked={!!m?.on} onChange={(v) => void run("mon", async () => { await api(`${base}/security`, { method: "PUT", body: { kind: "monitor", on: v, path: m?.path ?? "/" } }); await reload(); }, v ? "5분마다 확인하고, 멈추면 메일로 알려 드려요." : "상태 확인을 껐어요.")} label="사이트 상태 확인" />
              {m?.on && m.lastAt && <p className="text-sm text-muted">{dt(m.lastAt)} · {m.lastOk ? <span className="text-ok">정상 {m.lastMs}ms</span> : <span className="text-bad">응답 없음</span>}</p>}
              <Button variant="ghost" loading={busy === "purge"} onClick={() => void change("purge", { kind: "purge" }, "캐시를 비웠어요.")}>캐시 비우기</Button>
            </section>
          </div>
        </>
      )}

      {((wss.data ?? []).length > 0 || !z.purchased) && (
        <section className={cx(card, "flex flex-wrap items-center justify-between gap-4")}>
          {(wss.data ?? []).length > 0 && (
            <div className="flex items-center gap-3 text-sm font-semibold">워크스페이스
              <Select aria-label="워크스페이스" className="!w-56" value={z.workspaceId ?? ""} onChange={(e) => void run("ws", async () => { await api(base, { method: "PATCH", body: { workspaceId: e.target.value || null } }); await reload(); }, "옮겼어요.")}><option value="">개인용</option>{wss.data!.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
            </div>
          )}
          {!z.purchased && <button className="ml-auto text-sm text-muted hover:text-bad" onClick={() => void (async () => {
            if (!(await ask.confirm(`${z.name} 을(를) Audest에서 뺄까요? DNS 레코드도 함께 지워져요. 네임서버를 원래대로 돌려 두세요.`))) return;
            await run("del", async () => { await api(base, { method: "DELETE" }); navTo(router, home); }, "뺐어요.");
          })()}>이 도메인 빼기</button>}
        </section>
      )}
    </>
  );
}
