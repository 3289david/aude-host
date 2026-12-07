"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, krw, mb } from "@/lib/api";
import { Button, Input, Loading, useApi, useAction, Modal, cx, toast } from "@/components/ui";
import { MIN, type Spec } from "../pools/alloc";
import { KINDS, freeOf, type Pool } from "../pools/shared";

/** 사양 밖에서 따로 도는 서버 (무료 서버 등) */
type Solo = { id: string; name: string; address?: string | null; status: string; category: string; expiresAt: string; poolId: string | null; owner: boolean; plan: { isFree: boolean; memoryMb: number; diskMb: number; cpuPercent: number } };

const METHODS = [["POINTS", "포인트"], ["GROBLE", "카드"], ["BANK_TRANSFER", "무통장"], ["CRYPTO", "가상화폐"]] as const;
const canFit = (f: Spec) => f.memoryMb >= MIN.memoryMb && f.diskMb >= MIN.diskMb && f.cpuPercent >= MIN.cpuPercent;
const kindOf = (c: string) => KINDS.find((k) => k.id === c);
const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
const day = (d: string) => new Date(d).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
const STATUS: Record<string, [string, string]> = {
  ACTIVE: ["실행 중", "bg-ok"], PROVISIONING: ["만드는 중", "bg-warn"], SUSPENDED: ["정지됨", "bg-bad"],
  EXPIRED: ["만료됨", "bg-bad"], INSTALL_FAILED: ["설치 실패", "bg-bad"],
};

/** 얇은 사용량 막대 */
function Bar({ label, used, total, fmt }: { label: string; used: number; total: number; fmt: (n: number) => string }) {
  const pct = total ? Math.min(100, (used / total) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs"><span className="text-muted">{label}</span><span className="tabular-nums"><b>{fmt(used)}</b><span className="text-muted"> / {fmt(total)}</span></span></div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className={cx("h-full rounded-full", pct > 90 ? "bg-warn" : "bg-gradient-to-r from-accent to-[#c4b2ff]")} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

/** 서버 카드 하나 */
function ServerCard({ id, name, status, category, sub, owner, actions, address }: { id: string; name: string; status: string; category: string; sub: string; owner?: string; actions?: React.ReactNode; address?: string | null }) {
  const k = kindOf(category);
  const [label, dot] = STATUS[status] ?? [status, "bg-muted"];
  return (
    <div className="group overflow-hidden rounded-3xl border border-line bg-white/[0.03] transition hover:-translate-y-0.5 hover:border-accent/60">
      <Link href={`/servers/${id}`} className="block">
        <div className="relative overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {k && <img src={`/img/thumb/${k.img}.webp`} alt="" className="aspect-[16/8] w-full object-cover transition duration-500 group-hover:scale-105" />}
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold backdrop-blur"><i className={cx("h-2 w-2 rounded-full", dot, status === "ACTIVE" && "animate-pulse")} />{label}</span>
          {owner && <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs backdrop-blur">{owner}</span>}
        </div>
        <div className="px-5 pt-4">
          <div className="truncate text-lg font-bold group-hover:text-accent">{name}</div>
          <div className="mt-0.5 text-sm text-muted">{k?.name ?? category} · {sub}</div>
        </div>
      </Link>
      <div className="flex items-center gap-2 px-5 pb-5 pt-4">
        <Link href={`/servers/${id}`} className="flex-1 rounded-full bg-white py-2 text-center text-sm font-bold text-[#05060a] transition hover:-translate-y-px">관리하기</Link>
        <Quick id={id} status={status} address={address} />
        {actions}
      </div>
    </div>
  );
}

/** 목록에서 바로: 켜기 · 끄기 · 주소 복사 */
function Quick({ id, status, address }: { id: string; status: string; address?: string | null }) {
  const { busy, run } = useAction();
  const off = status !== "ACTIVE";
  const power = (action: "start" | "stop") => run(action, () => api(`/api/servers/${id}/power`, { body: { action } }), action === "start" ? "켜는 중이에요." : "끄는 중이에요.");
  const btn = "grid h-9 w-9 place-items-center rounded-full border border-line text-muted transition hover:border-white/40 hover:text-white disabled:opacity-30";
  return (
    <>
      <button title="켜기" aria-label="켜기" disabled={off || !!busy} onClick={() => void power("start")} className={cx(btn, "hover:border-ok/60 hover:text-ok")}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
      </button>
      <button title="끄기" aria-label="끄기" disabled={off || !!busy} onClick={() => void power("stop")} className={btn}>
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
      </button>
      {address && (
        <button title={`주소 복사 · ${address}`} aria-label="주소 복사" onClick={() => { void navigator.clipboard.writeText(address).then(() => toast.ok(`${address} 복사했어요.`)); }} className={btn}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></svg>
        </button>
      )}
    </>
  );
}

export function ServersView() {
  const router = useRouter();
  const sp = useSearchParams();
  const want = sp.get("new");
  const pools = useApi<Pool[]>("/api/pools");
  const all = useApi<Solo[]>("/api/servers");
  const addrOf = (sid: string) => all.data?.find((x) => x.id === sid)?.address ?? null;
  const { busy, run } = useAction();
  const [renewing, setRenewing] = useState<Pool | null>(null);
  const [method, setMethod] = useState<(typeof METHODS)[number][0]>("POINTS");
  const [depositor, setDepositor] = useState("");

  // 유료 서버는 구매 1번 = 서버 1개. 아직 서버를 안 만든 구매가 있으면 거기에 만든다
  const usable = (pools.data ?? []).find((p) => new Date(p.expiresAt) > new Date() && p.isOwner && p.servers.length === 0 && canFit(freeOf(p)));
  /** + 서버 만들기: 비어 있는 유료 서버가 있으면 거기에, 없으면 구매로 */
  const createServer = (category?: string) => {
    if (!pools.data) return;
    if (usable) router.push(`/pools/${usable.id}/new${category ? `?category=${category}` : ""}`);
    else router.push(`/order?mode=pool${category ? `&for=${category}` : ""}`);
  };


  // 홈 상품 카드에서 넘어온 경우 (?new=MINECRAFT)
  const [handled, setHandled] = useState(false);
  useEffect(() => {
    if (!want || handled || !pools.data) return;
    setHandled(true);
    createServer(want);
  }, [want, pools.data, handled]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!pools.data || !all.data) return <Loading error={pools.error ?? all.error} />;
  const solos = all.data.filter((s) => !s.poolId);
  const empty = pools.data.length === 0 && solos.length === 0;
  const reload = async () => { await Promise.all([pools.reload(), all.reload()]); };

  return (
    <div className="space-y-12">
      {/* 맨 위: 할 일 두 가지 */}
      <div className="flex flex-wrap justify-center gap-3">
        <button onClick={() => createServer()} className="rounded-full bg-white px-7 py-3 font-bold text-[#05060a] transition hover:-translate-y-px">+ 서버 만들기</button>
        <Link href="/order?mode=pool" className="rounded-full border border-white/20 px-7 py-3 font-bold transition hover:border-white/50">유료 서버 구매</Link>
      </div>

      {empty && (
        <div className="rounded-[2rem] border border-line bg-white/[0.03] p-10 text-center">
          <p className="text-xl font-bold">아직 서버가 없어요</p>
          <p className="mt-2 text-muted">무료 서버로 시작하거나, 유료 서버를 구매해 보세요.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/order?mode=free" className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a]">무료로 시작하기</Link>
            <Link href="/order?mode=pool" className="rounded-full border border-white/20 px-6 py-3 text-sm font-bold">유료 서버 구매</Link>
          </div>
        </div>
      )}

      {/* 유료 서버: 구매 1번 = 서버 1개 */}
      {pools.data.map((p) => {
        const f = freeOf(p);
        const expired = new Date(p.expiresAt) < new Date();
        const left = daysLeft(p.expiresAt);
        return (
          <section key={p.id}>
            <div className="rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)] p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold tracking-widest text-muted">{p.isOwner ? "유료 서버" : `${p.ownerName} 님의 유료 서버`}</div>
                  <div className="mt-1 text-2xl font-extrabold">RAM {mb(p.memoryMb)} · {+(p.cpuPercent / 100).toFixed(2)} vCPU</div>
                  <div className={cx("mt-1 text-sm", expired ? "text-bad" : left <= 3 ? "text-warn" : "text-muted")}>{expired ? "만료됨 · 갱신하면 다시 켜져요" : `${day(p.expiresAt)}까지 · ${left}일 남음`}</div>
                </div>
                <div className="flex flex-wrap gap-2 text-sm">
                  {p.isOwner && !expired && <Link href={`/order?mode=pool&upgrade=${p.id}`} className="rounded-full border border-line px-4 py-2 font-semibold transition hover:border-white/40">업그레이드</Link>}
                  <button onClick={() => setRenewing(p)} className={cx("rounded-full px-4 py-2 font-semibold transition", expired || left <= 3 ? "bg-accent text-white" : "border border-line hover:border-white/40")}>30일 연장</button>
                </div>
              </div>
              <div className="mt-6 grid gap-5 sm:grid-cols-3">
                <div className="text-sm"><span className="text-muted">RAM</span> <b>{mb(p.memoryMb)}</b></div>
                <div className="text-sm"><span className="text-muted">CPU</span> <b>{+(p.cpuPercent / 100).toFixed(2)} vCPU</b></div>
                <div>
                  <Bar label="저장공간" used={p.used.diskMb} total={p.diskMb} fmt={mb} />
                  <div className="mt-2 text-right text-xs">
                    {p.storageMaxed ? <span className="text-muted">최대 100GB</span> : p.storagePending ? <span className="text-muted">늘리기 검토 중</span> : (
                      <button disabled={busy === `st${p.id}`} onClick={() => run(`st${p.id}`, async () => {
                        const r = await api<{ status: string; usagePct: number }>(`/api/pools/${p.id}/storage`, { method: "POST" });
                        await pools.reload();
                        toast.ok(r.status === "APPROVED" ? "저장공간이 20GB 늘었어요." : `신청했어요. (사용량 ${r.usagePct}%) 검토 후 늘려 드려요.`);
                      })} className="font-semibold text-accent hover:underline">{busy === `st${p.id}` ? "신청 중…" : "+20GB 무료로 늘리기"}</button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {p.servers.map((s) => (
                <ServerCard key={s.id} id={s.id} name={s.name} status={s.status} category={s.category} address={addrOf(s.id)} owner={s.mine ? undefined : s.ownerName}
                  sub={`RAM ${mb(s.memoryMb)} · CPU ${s.cpuPercent}%`} />
              ))}
              {!expired && p.isOwner && p.servers.length === 0 && (
                <button onClick={() => (canFit(f) ? router.push(`/pools/${p.id}/new`) : toast.err(new Error("서버를 만들 수 없어요.")))}
                  className="grid min-h-[16rem] place-items-center rounded-3xl border-2 border-dashed border-line text-muted transition hover:border-accent hover:text-white">
                  <span className="text-center"><span className="block text-4xl font-light">+</span><span className="mt-1 block font-semibold">서버 만들기</span><span className="mt-1 block text-xs">RAM {mb(p.memoryMb)}</span></span>
                </button>
              )}
            </div>
          </section>
        );
      })}

      {/* 사양 밖의 서버 (무료 서버 등) */}
      {solos.length > 0 && (
        <section>
          <h2 className="mb-4 text-sm font-semibold tracking-widest text-muted">내 서버</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {solos.map((s) => {
              const left = daysLeft(s.expiresAt);
              return (
                <ServerCard key={s.id} id={s.id} name={s.name} status={s.status} category={s.category} address={addrOf(s.id)}
                  sub={`RAM ${mb(s.plan.memoryMb)} · ${left > 0 ? `${left}일 남음` : "만료됨"}`}
                  actions={s.plan.isFree && s.owner && left <= 2 && (
                    <button disabled={busy === `f${s.id}`} onClick={() => run(`f${s.id}`, async () => { await api(`/api/servers/${s.id}/renew-free`, { method: "POST" }); await reload(); }, "7일 연장했어요.")}
                      className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white">무료 연장</button>
                  )} />
              );
            })}
          </div>
        </section>
      )}

      <Modal open={!!renewing} onClose={() => setRenewing(null)} title="30일 연장">
        {renewing && (
          <div className="space-y-4">
            <p className="text-sm text-muted">이 유료 서버를 30일 더 써요.</p>
            <div className="text-3xl font-extrabold">{krw(renewing.renewKrw)}</div>
            <div className="grid grid-cols-4 gap-2">
              {METHODS.map(([id, label]) => (
                <button key={id} type="button" onClick={() => setMethod(id)} className={cx("rounded-xl border py-2.5 text-sm font-semibold transition", method === id ? "border-accent bg-accent/15 ring-2 ring-accent/40" : "border-line hover:bg-panel2")}>{label}</button>
              ))}
            </div>
            {method === "BANK_TRANSFER" && <Input placeholder="입금자명" value={depositor} onChange={(e) => setDepositor(e.target.value)} />}
            <Button className="w-full" loading={busy === "renew"} disabled={method === "BANK_TRANSFER" && !depositor.trim()} onClick={() => run("renew", async () => {
              const r = await api<{ id: string; status: string }>("/api/orders", { body: { type: "POOL_RENEWAL", method, payload: { poolId: renewing.id }, depositorName: method === "BANK_TRANSFER" ? depositor : undefined } });
              setRenewing(null);
              if (r.status === "FULFILLED") { await reload(); router.refresh(); toast.ok("연장했어요."); } else router.push(`/orders/${r.id}`);
            })}>연장하기</Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

