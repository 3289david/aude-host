"use client";
import { copyText } from "@/lib/copy";
import { navTo } from "@/components/TopLoader";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, krw, mb } from "@/lib/api";
import { Button, Input, Loading, useApi, useAction, Modal, cx, toast } from "@/components/ui";
import { MIN, type Spec } from "../pools/alloc";
import { KINDS, freeOf, type Pool } from "../pools/shared";
import { planName } from "@/lib/plans";

/** 사양 밖에서 따로 도는 서버 (무료 서버 등) */
type Solo = { id: string; name: string; address?: string | null; status: string; category: string; expiresAt: string; poolId: string | null; owner: boolean; plan: { isFree: boolean; memoryMb: number; diskMb: number; cpuPercent: number } };

const METHODS = [["POINTS", "포인트"], ["GROBLE", "카드"], ["BANK_TRANSFER", "무통장"], ["CRYPTO", "가상화폐"]] as const;
const canFit = (f: Spec) => f.memoryMb >= MIN.memoryMb && f.diskMb >= MIN.diskMb && f.cpuPercent >= MIN.cpuPercent;
const kindOf = (c: string) => KINDS.find((k) => k.id === c);
const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
const day = (d: string) => new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
const STATUS: Record<string, [string, string]> = {
  ACTIVE: ["준비됨", "bg-ok"], PROVISIONING: ["만드는 중", "bg-warn"], SUSPENDED: ["정지됨", "bg-bad"],
  EXPIRED: ["만료됨", "bg-bad"], INSTALL_FAILED: ["설치 실패", "bg-bad"],
};

/** 서버 카드 하나 (무료 · 유료 · 설치 전 모두 같은 모양) */
function ServerCard({ href, img, contain, badge, title, sub, warn, quick, main, extra, foot }: {
  href?: string; img: string; contain?: boolean; badge?: [string, string]; title: string; sub: string; warn?: boolean;
  quick?: { id: string; status: string; address?: string | null }; main?: React.ReactNode; extra?: React.ReactNode; foot?: React.ReactNode;
}) {
  // 설치가 끝난 서버는 "실행 중" 대신 지금 실제 상태를 보여 준다
  const live = useLive(quick?.id, quick?.status === "ACTIVE");
  if (quick?.status === "ACTIVE") badge = LIVE[live ?? ""] ?? (live ? ["상태 확인 안 됨", "bg-white/30"] : ["확인 중", "bg-white/30"]);
  const pic = (
    <div className="relative overflow-hidden bg-[#0b0d14]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img loading="lazy" decoding="async" src={img} alt="" className={cx("aspect-[16/8] w-full transition duration-500 group-hover:scale-105", contain ? "object-contain p-3 [mask-image:radial-gradient(closest-side,#000_75%,transparent)]" : "object-cover")} />
      {badge && <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold backdrop-blur"><i className={cx("h-2 w-2 rounded-full", badge[1])} />{badge[0]}</span>}
    </div>
  );
  const head = (
    <div className="px-5 pt-4">
      <div className="truncate text-lg font-bold group-hover:text-accent">{title}</div>
      <div className={cx("mt-0.5 text-sm", warn ? "text-warn" : "text-muted")}>{sub}</div>
    </div>
  );
  return (
    <div className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-accent/60">
      {href ? <Link href={href} className="block">{pic}{head}</Link> : <>{pic}{head}</>}
      <div className="mt-auto space-y-3 px-5 pb-5 pt-4">
        <div className="flex flex-wrap items-center gap-2">
          {quick && <Quick address={quick.address} />}
          <span className="ml-auto flex gap-2">{main}</span>
        </div>
        {extra && <div className="flex flex-wrap gap-2 text-xs">{extra}</div>}
        {foot}
      </div>
    </div>
  );
}

/** 목록에서 바로: 주소 복사만 (켜기 · 끄기는 관리 화면에서) */
export function Quick({ address }: { id?: string; status?: string; address?: string | null }) {
  if (!address) return null;
  return (
    <button title={`주소 복사 · ${address}`} onClick={() => { void copyText(address).then((ok) => (ok ? toast.ok(`${address} 복사했어요.`) : toast.err("복사하지 못했어요."))); }}
      className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs text-muted transition hover:border-white/40 hover:text-white">
      <span className="truncate font-mono">{address}</span>
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth={2}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
    </button>
  );
}

/** 실제로 켜져 있는지: 설치가 끝난 서버만 물어본다 */
const LIVE: Record<string, [string, string]> = { running: ["켜져 있음", "bg-ok animate-pulse"], starting: ["켜는 중", "bg-warn animate-pulse"], stopping: ["끄는 중", "bg-warn"], offline: ["꺼져 있음", "bg-white/40"] };
function useLive(id: string | undefined, active: boolean) {
  const [st, setSt] = useState<string | null>(null);
  useEffect(() => {
    if (!id || !active) return;
    let stop = false;
    const tick = () => api<{ state: string }>(`/api/servers/${id}/resources`).then((r) => { if (!stop) setSt(r.state); }).catch(() => { if (!stop) setSt("unknown"); });
    void tick();
    const t = setInterval(tick, 30_000);
    return () => { stop = true; clearInterval(t); };
  }, [id, active]);
  return st;
}

export function ServersView() {
  const router = useRouter();
  const sp = useSearchParams();
  const want = sp.get("new");
  const pools = useApi<Pool[]>("/api/pools?ws=1");
  const all = useApi<Solo[]>("/api/servers?ws=1");
  const addrOf = (sid: string) => all.data?.find((x) => x.id === sid)?.address ?? null;
  const { busy, run } = useAction();
  const [renewing, setRenewing] = useState<Pool | null>(null);
  const [method, setMethod] = useState<(typeof METHODS)[number][0]>("POINTS");
  const [depositor, setDepositor] = useState("");

  // 유료 서버는 구매 1번 = 서버 1개: 종류 · 이름은 주문할 때 고른다. 예전 링크(?new=종류)는 주문 화면으로
  useEffect(() => { if (want) router.replace(`/order?mode=pool&line=${encodeURIComponent(want)}`); }, [want]); // eslint-disable-line react-hooks/exhaustive-deps
  // 서버 화면의 '30일 연장'에서 왔으면 (?renew=구매 ID) 연장 창을 바로 연다
  const renewId = sp.get("renew");
  useEffect(() => { if (renewId && pools.data) { const p = pools.data.find((x) => x.id === renewId); if (p) setRenewing(p); } }, [renewId, pools.data]);

  if (!pools.data || !all.data) return <Loading error={pools.error ?? all.error} />;
  // 팀원이 산 서버는 내 구매 목록에 없으니 여기서 보여 준다
  const pooled = new Set(pools.data.flatMap((p) => (p.servers ?? []).map((x) => x.id))), solos = all.data.filter((s) => !pooled.has(s.id));
  const empty = pools.data.length === 0 && solos.length === 0;
  const reload = async () => { await Promise.all([pools.reload(), all.reload()]); };

  const small = "rounded-full border border-line px-3 py-1.5 font-semibold transition hover:border-white/40";
  const primary = "rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a] transition hover:-translate-y-px";
  const statusOf = (st: string, ok = true): [string, string] => STATUS[st] ? [STATUS[st]![0], cx(STATUS[st]![1], st === "ACTIVE" && ok && "animate-pulse")] : [st, "bg-muted"];

  return (
    <div className="space-y-8">
      {/* 맨 위: 작은 제목 + 구매하기 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">내 서버</h1>
        <Link href="/order" className={primary}>+ 구매하기</Link>
      </div>

      {empty && (
        <div className="rounded-[2rem] border border-line bg-white/[0.03] p-10 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src="/img/servers/empty.webp" alt="" className="mx-auto mb-4 h-40 w-40 object-contain [mask-image:radial-gradient(closest-side,#000_70%,transparent)]" />
          <p className="text-xl font-bold">아직 서버가 없어요</p>
          <p className="mt-2 text-muted">무료 서버로 시작하거나, 유료 서버를 구매해 보세요.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/order?mode=free" className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a]">무료로 시작하기</Link>
            <Link href="/order?mode=pool" className="rounded-full border border-white/20 px-6 py-3 text-sm font-bold">유료 서버 구매</Link>
          </div>
        </div>
      )}

      {/* 모든 서버를 같은 카드로: 유료(설치 전 포함) → 무료 */}
      <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {pools.data.map((p) => {
          const f = freeOf(p);
          const expired = new Date(p.expiresAt) < new Date();
          const left = daysLeft(p.expiresAt);
          const srv = p.servers[0];
          const kind = kindOf(srv?.category ?? p.category ?? "");
          const plan = `${planName(p.memoryMb, p.category)} · ${mb(p.memoryMb)} · ${expired ? "만료됨" : `${left}일 남음`}${p.autoRenew ? " · 자동 연장" : ""}`;
          const renew = <button onClick={() => setRenewing(p)} className={cx(small, (expired || left <= 3) && "border-accent bg-accent text-white")}>30일 연장</button>;
          const upgrade = p.isOwner && !expired && <Link href={`/order?mode=pool&upgrade=${p.id}`} className={small}>업그레이드</Link>;
          const storage = (
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span>저장공간 {mb(p.diskUsedMb)} / {mb(p.diskMb)}</span>
              {p.storageMaxed ? <span>최대 100GB</span> : p.diskUsedMb / p.diskMb < 0.8 ? null : (
                <button disabled={busy === `st${p.id}`} onClick={() => run(`st${p.id}`, async () => {
                  const r = await api<{ status: string; usagePct: number }>(`/api/pools/${p.id}/storage`, { method: "POST" });
                  await pools.reload();
                  toast.ok(r.status === "APPROVED" ? "저장공간이 20GB 늘었어요." : `사용량 ${r.usagePct}%`);
                })} className="rounded-full bg-accent px-3 py-1 font-semibold text-white">{busy === `st${p.id}` ? "늘리는 중…" : "+20GB 무료로 늘리기"}</button>
              )}
            </div>
          );
          if (!srv) return (
            <ServerCard key={p.id} img="/img/servers/install.webp" badge={["설치 전", "bg-warn"]}
              title={kind ? `새 ${kind.name}` : "새 유료 서버"} sub={plan} warn={!expired && left <= 3}
              main={p.isOwner && !expired && <button onClick={() => (canFit(f) ? navTo(router, `/pools/${p.id}/new`) : toast.err(new Error("서버를 만들 수 없어요.")))} className={primary}>설치하기</button>}
              extra={<>{upgrade}{renew}</>} foot={storage} />
          );
          return (
            <ServerCard key={p.id} href={`/servers/${srv.id}`} img={`/img/thumb/${kind?.img ?? "vps"}.webp`} badge={statusOf(srv.status)}
              title={srv.name} sub={`${kind?.name ?? "유료 서버"} · ${plan}${srv.mine ? "" : ` · ${srv.ownerName}`}`} warn={expired || left <= 3}
              quick={{ id: srv.id, status: srv.status, address: addrOf(srv.id) }}
              main={<Link href={`/servers/${srv.id}`} className={primary}>관리하기</Link>}
              extra={<>{upgrade}{renew}</>} foot={storage} />
          );
        })}

        {solos.map((s) => {
          const left = daysLeft(s.expiresAt);
          const kind = kindOf(s.category);
          return (
            <ServerCard key={s.id} href={`/servers/${s.id}`} img={`/img/thumb/${kind?.img ?? "vps"}.webp`} badge={statusOf(s.status)}
              title={s.name} sub={`${kind?.name ?? s.category} · ${s.plan.isFree ? "무료" : planName(s.plan.memoryMb, s.category)} · ${mb(s.plan.memoryMb)} · ${left > 0 ? `${left}일 남음` : "만료됨"}`} warn={left <= 2}
              quick={{ id: s.id, status: s.status, address: s.address }}
              main={<Link href={`/servers/${s.id}`} className={primary}>관리하기</Link>}
              extra={s.plan.isFree && s.owner && left <= 2 && (
                <button disabled={busy === `f${s.id}`} onClick={() => run(`f${s.id}`, async () => { await api(`/api/servers/${s.id}/renew-free`, { method: "POST" }); await reload(); }, "7일 연장했어요.")}
                  className={cx(small, "border-accent bg-accent text-white")}>무료 연장</button>
              )} />
          );
        })}
      </div>

      <Modal open={!!renewing} onClose={() => setRenewing(null)} title="30일 연장">
        {renewing && (
          <div className="space-y-4">
            <p className="text-sm text-muted">이 유료 서버를 30일 더 써요.</p>
            <RenewPrice poolId={renewing.id} krw0={renewing.renewKrw} />
            {renewing.isOwner && (
              <AutoRenew pool={renewing} onChange={async (on) => { setRenewing({ ...renewing, autoRenew: on }); await pools.reload(); }} />
            )}
            <div className="grid grid-cols-4 gap-2">
              {METHODS.map(([id, label]) => (
                <button key={id} type="button" onClick={() => setMethod(id)} className={cx("rounded-xl border py-2.5 text-sm font-semibold transition", method === id ? "border-accent bg-accent/15 ring-2 ring-accent/40" : "border-line hover:bg-panel2")}>{label}</button>
              ))}
            </div>
            {method === "BANK_TRANSFER" && <Input placeholder="입금자명" value={depositor} onChange={(e) => setDepositor(e.target.value)} />}
            <Button className="w-full" loading={busy === "renew"} disabled={method === "BANK_TRANSFER" && !depositor.trim()} onClick={() => run("renew", async () => {
              const r = await api<{ id: string; status: string }>("/api/orders", { body: { type: "POOL_RENEWAL", method, payload: { poolId: renewing.id }, depositorName: method === "BANK_TRANSFER" ? depositor : undefined } });
              setRenewing(null);
              if (r.status === "FULFILLED") { await reload(); router.refresh(); toast.ok("연장했어요."); } else navTo(router, `/orders/${r.id}`);
            })}>연장하기</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** 포인트로 자동 연장 켜기 · 끄기 */
function AutoRenew({ pool, onChange }: { pool: Pool; onChange: (on: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const flip = async () => {
    setBusy(true);
    try {
      const on = !pool.autoRenew;
      await api(`/api/pools/${pool.id}/auto-renew`, { body: { on } });
      await onChange(on);
      toast.ok(on ? "자동 연장을 켰어요." : "자동 연장을 껐어요.");
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <button type="button" role="switch" aria-checked={pool.autoRenew} disabled={busy} onClick={() => void flip()}
      className={cx("flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition", pool.autoRenew ? "border-accent/60 bg-accent/10" : "border-line hover:border-white/25")}>
      <span className={cx("relative h-6 w-11 shrink-0 rounded-full transition", pool.autoRenew ? "bg-accent" : "bg-white/15")}>
        <span className={cx("absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all", pool.autoRenew ? "left-[22px]" : "left-0.5")} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">포인트로 자동 연장</span>
        <span className="block text-xs text-muted">만료 하루 전에 포인트로 30일 연장해요. 포인트가 모자라면 메일로 알려 드려요.</span>
      </span>
    </button>
  );
}

/** 연장 금액: 이벤트 할인 · 내 쿠폰이 붙으면 원래 금액을 지우고 할인된 금액을 보여 준다 */
function RenewPrice({ poolId, krw0 }: { poolId: string; krw0: number }) {
  const [pv, setPv] = useState<{ amount: number; discount: number; label: string; total: number } | null>(null);
  useEffect(() => {
    let off = false;
    api<{ amount: number; discount: number; label: string; total: number }>("/api/orders/preview", { body: { type: "POOL_RENEWAL", payload: { poolId } } }).then((r) => { if (!off) setPv(r); }).catch(() => undefined);
    return () => { off = true; };
  }, [poolId]);
  if (!pv || pv.discount <= 0) return <div className="text-3xl font-extrabold">{krw(krw0)}</div>;
  return (
    <div>
      <div className="text-sm text-muted"><span className="line-through">{krw(pv.amount)}</span> <span className="ml-1 text-[#a3e68c]">{pv.label} -{krw(pv.discount)}</span></div>
      <div className="text-3xl font-extrabold">{krw(pv.total)}</div>
    </div>
  );
}
