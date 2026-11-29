"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, krw, mb } from "@/lib/api";
import { Button, Input, Loading, useApi, useAction, Modal, cx, toast } from "@/components/ui";
import { Alloc, MIN, type Spec } from "../pools/alloc";
import { KINDS, freeOf, type Pool, type PoolServer } from "../pools/shared";

/** 사양 밖에서 따로 도는 서버 (무료 서버 등) */
type Solo = { id: string; name: string; status: string; category: string; expiresAt: string; poolId: string | null; owner: boolean; plan: { isFree: boolean; memoryMb: number; diskMb: number; cpuPercent: number } };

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
function ServerCard({ id, name, status, category, sub, owner, actions }: { id: string; name: string; status: string; category: string; sub: string; owner?: string; actions?: React.ReactNode }) {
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
        {actions}
      </div>
    </div>
  );
}

export function ServersView() {
  const router = useRouter();
  const sp = useSearchParams();
  const want = sp.get("new");
  const pools = useApi<Pool[]>("/api/pools");
  const all = useApi<Solo[]>("/api/servers");
  const { busy, run } = useAction();
  const [resizing, setResizing] = useState<{ pool: Pool; server: PoolServer } | null>(null);
  const [alloc, setAlloc] = useState<Spec>({ memoryMb: 1024, diskMb: 5120, cpuPercent: 50 });
  const [renewing, setRenewing] = useState<Pool | null>(null);
  const [upgrading, setUpgrading] = useState<Pool | null>(null);
  const [method, setMethod] = useState<(typeof METHODS)[number][0]>("POINTS");
  const [depositor, setDepositor] = useState("");
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [shareEmail, setShareEmail] = useState("");

  const usable = (pools.data ?? []).find((p) => new Date(p.expiresAt) > new Date() && canFit(freeOf(p)));
  /** + 서버 만들기: 남은 사양이 있으면 그 안에, 없으면 사양 구매로 */
  const createServer = (category?: string) => {
    if (!pools.data) return;
    if (usable) router.push(`/pools/${usable.id}/new${category ? `?category=${category}` : ""}`);
    else router.push(`/order?mode=pool${category ? `&for=${category}` : ""}`);
  };

  // 주문 화면에서 "추가금 결제로 늘리기" 로 넘어온 경우 (?upgrade=1)
  useEffect(() => {
    if (sp.get("upgrade") !== "1" || !pools.data) return;
    const p = pools.data.find((x) => x.isOwner && new Date(x.expiresAt) > new Date());
    if (p) setUpgrading(p);
    router.replace("/servers", { scroll: false });
  }, [sp, pools.data]); // eslint-disable-line react-hooks/exhaustive-deps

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
  /** 추가금 결제로 늘릴 내 사양 (만료 안 된 것 중 첫 번째) */
  const mine = pools.data.find((p) => p.isOwner && new Date(p.expiresAt) > new Date());

  return (
    <div className="space-y-12">
      {/* 맨 위: 할 일 두 가지 */}
      <div className="flex flex-wrap justify-center gap-3">
        <button onClick={() => createServer()} className="rounded-full bg-white px-7 py-3 font-bold text-[#05060a] transition hover:-translate-y-px">+ 서버 만들기</button>
        {mine ? <button onClick={() => setUpgrading(mine)} className="rounded-full border border-white/20 px-7 py-3 font-bold transition hover:border-white/50">추가금 결제</button>
          : <Link href="/order?mode=pool" className="rounded-full border border-white/20 px-7 py-3 font-bold transition hover:border-white/50">사양 사기</Link>}
      </div>

      {empty && (
        <div className="rounded-[2rem] border border-line bg-white/[0.03] p-10 text-center">
          <p className="text-xl font-bold">아직 서버가 없어요</p>
          <p className="mt-2 text-muted">무료 서버로 시작하거나, 사양을 사서 여러 서버를 만들어 보세요.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/order?mode=free" className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a]">무료로 시작하기</Link>
            <Link href="/order?mode=pool" className="rounded-full border border-white/20 px-6 py-3 text-sm font-bold">사양 사기</Link>
          </div>
        </div>
      )}

      {/* 사양마다: 위에 남은 자원, 아래에 그 안의 서버들 */}
      {pools.data.map((p) => {
        const f = freeOf(p);
        const expired = new Date(p.expiresAt) < new Date();
        const left = daysLeft(p.expiresAt);
        return (
          <section key={p.id}>
            <div className="rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)] p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold tracking-widest text-muted">{p.isOwner ? "내 사양" : `${p.ownerName} 님의 사양`}</div>
                  <div className="mt-1 text-2xl font-extrabold">RAM {mb(p.memoryMb)}</div>
                  <div className={cx("mt-1 text-sm", expired ? "text-bad" : left <= 3 ? "text-warn" : "text-muted")}>{expired ? "만료됨 · 갱신하면 다시 켜져요" : `${day(p.expiresAt)}까지 · ${left}일 남음`}</div>
                </div>
                <div className="flex flex-wrap gap-2 text-sm">
                  <button onClick={() => { setShareEmail(""); setSharingId(p.id); }} className="rounded-full border border-line px-4 py-2 font-semibold transition hover:border-white/40">함께 쓰기{p.members.length > 0 && ` · ${p.members.length + 1}명`}</button>
                  {p.isOwner && !expired && <button onClick={() => setUpgrading(p)} className="rounded-full border border-line px-4 py-2 font-semibold transition hover:border-white/40">사양 늘리기</button>}
                  <button onClick={() => setRenewing(p)} className={cx("rounded-full px-4 py-2 font-semibold transition", expired || left <= 3 ? "bg-accent text-white" : "border border-line hover:border-white/40")}>30일 연장</button>
                </div>
              </div>
              <div className="mt-6 grid gap-5 sm:grid-cols-3">
                <Bar label="RAM" used={p.used.memoryMb} total={p.memoryMb} fmt={mb} />
                <Bar label="CPU" used={p.used.cpuPercent} total={p.cpuPercent} fmt={(n) => `${n}%`} />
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
                <ServerCard key={s.id} id={s.id} name={s.name} status={s.status} category={s.category} owner={s.mine ? undefined : s.ownerName}
                  sub={`RAM ${mb(s.memoryMb)} · CPU ${s.cpuPercent}%`}
                  actions={s.canResize && <button onClick={() => { setAlloc({ memoryMb: s.memoryMb, diskMb: s.diskMb, cpuPercent: s.cpuPercent }); setResizing({ pool: p, server: s }); }} className="rounded-full border border-line px-4 py-2 text-sm font-semibold transition hover:border-white/40">크기</button>} />
              ))}
              {!expired && (
                <button onClick={() => (canFit(f) ? router.push(`/pools/${p.id}/new`) : toast.err(new Error("남은 RAM 이 없어요. 다른 서버 크기를 줄이거나 추가금 결제로 사양을 늘려 주세요.")))}
                  className="grid min-h-[16rem] place-items-center rounded-3xl border-2 border-dashed border-line text-muted transition hover:border-accent hover:text-white">
                  <span className="text-center"><span className="block text-4xl font-light">+</span><span className="mt-1 block font-semibold">서버 추가</span><span className="mt-1 block text-xs">남은 RAM {mb(Math.max(0, f.memoryMb))}</span></span>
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
                <ServerCard key={s.id} id={s.id} name={s.name} status={s.status} category={s.category}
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

      <Modal open={!!resizing} onClose={() => setResizing(null)} title={resizing ? `${resizing.server.name} 크기` : ""}>
        {resizing && (
          <div className="space-y-5">
            <Alloc value={alloc} onChange={setAlloc} max={freeOf(resizing.pool, resizing.server)} />
            <Button className="w-full" loading={busy === "resize"} onClick={() => run("resize", async () => {
              await api(`/api/pools/${resizing.pool.id}/servers/${resizing.server.id}`, { method: "PATCH", body: alloc });
              setResizing(null); await pools.reload(); toast.ok("바꿨어요. 재시작하면 적용돼요.");
            })}>적용</Button>
          </div>
        )}
      </Modal>

      <Modal open={!!sharingId} onClose={() => setSharingId(null)} title="함께 쓰기 · 최대 10명">
        {(() => {
          const p = pools.data!.find((x) => x.id === sharingId);
          if (!p) return null;
          return (
            <div className="space-y-4">
              {p.isOwner && (
                <div className="flex gap-2">
                  <Input type="email" placeholder="가입 이메일" value={shareEmail} onChange={(e) => setShareEmail(e.target.value)} />
                  <Button loading={busy === "share"} disabled={!shareEmail.includes("@") || p.members.length + 1 >= 10} onClick={() => run("share", async () => { await api(`/api/pools/${p.id}/members`, { body: { email: shareEmail } }); setShareEmail(""); await pools.reload(); }, "추가했어요.")}>추가</Button>
                </div>
              )}
              <div className="divide-y divide-line rounded-2xl border border-line">
                <div className="px-4 py-3 text-sm"><b>{p.ownerName}</b> <span className="text-muted">소유자</span></div>
                {p.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span><b>{m.name}</b>{m.me && <span className="text-muted"> (나)</span>}{m.email && <span className="ml-2 text-muted">{m.email}</span>}</span>
                    {(p.isOwner || m.me) && <button className="text-xs text-bad" onClick={() => { if (confirm(m.me ? "나갈까요? 만든 서버는 남아요." : `${m.name} 님을 뺄까요? 만든 서버는 남아요.`)) void run("rm", async () => { await api(`/api/pools/${p.id}/members/${m.id}`, { method: "DELETE" }); if (m.me) setSharingId(null); await reload(); }); }}>{m.me ? "나가기" : "빼기"}</button>}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </Modal>

      <Upgrade pool={upgrading} onClose={() => setUpgrading(null)} done={reload} />

      <Modal open={!!renewing} onClose={() => setRenewing(null)} title="30일 연장">
        {renewing && (
          <div className="space-y-4">
            <p className="text-sm text-muted">이 사양 안의 서버가 모두 함께 연장돼요.</p>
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

type Lim = { min: number; max: number; step: number };
/** 추가금 결제: 지금 사양에서 RAM · CPU 를 늘리고, 남은 기간만큼만 낸다 */
function Upgrade({ pool, onClose, done }: { pool: Pool | null; onClose: () => void; done: () => Promise<void> }) {
  const router = useRouter();
  const [ram, setRam] = useState(0);
  const [cpu, setCpu] = useState(0);
  const [method, setMethod] = useState<(typeof METHODS)[number][0]>("POINTS");
  const [depositor, setDepositor] = useState("");
  const [quote, setQuote] = useState<{ krw: number; days: number } | { error: string } | null>(null);
  const [lim, setLim] = useState<{ memoryMb: Lim; cpuPercent: Lim } | null>(null);
  const { busy, run } = useAction();

  useEffect(() => { if (pool) { setRam(Math.min(pool.memoryMb + 4096, 32768)); setCpu(pool.cpuPercent); setQuote(null); } }, [pool]);
  useEffect(() => {
    if (!pool || !ram) return;
    if (ram === pool.memoryMb && cpu === pool.cpuPercent) { setQuote(null); return; }
    let off = false;
    const t = setTimeout(() => {
      api<{ krw: number; days: number; limits: { memoryMb: Lim; cpuPercent: Lim } }>(`/api/pools/${pool.id}/upgrade?memoryMb=${ram}&cpuPercent=${cpu}`)
        .then((r) => { if (!off) { setQuote({ krw: r.krw, days: r.days }); setLim(r.limits); } })
        .catch((e) => { if (!off) setQuote({ error: e instanceof Error ? e.message : String(e) }); });
    }, 200);
    return () => { off = true; clearTimeout(t); };
  }, [pool, ram, cpu]);

  if (!pool) return null;
  const maxRam = lim?.memoryMb.max ?? 32768, maxCpu = lim?.cpuPercent.max ?? 3200;
  const rams = Array.from({ length: Math.floor((maxRam - pool.memoryMb) / 4096) }, (_, i) => pool.memoryMb + (i + 1) * 4096);
  const cpus = [0, 50, 100, 200, 400].map((d) => pool.cpuPercent + d).filter((c) => c <= maxCpu);
  const price = quote && "krw" in quote ? quote : null;
  const chip = (on: boolean) => cx("rounded-2xl border px-3 py-3 text-center transition", on ? "border-accent bg-accent/15 ring-2 ring-accent/40" : "border-line hover:border-white/30");

  return (
    <Modal open onClose={onClose} title="추가금 결제 · 사양 늘리기">
      <div className="space-y-6">
        <div>
          <div className="mb-2 flex justify-between text-sm"><span className="text-muted">RAM</span><span>지금 <b>{mb(pool.memoryMb)}</b></span></div>
          {rams.length === 0 ? <p className="text-sm text-muted">이미 가장 큰 크기예요.</p> : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              <button onClick={() => setRam(pool.memoryMb)} className={chip(ram === pool.memoryMb)}><div className="font-bold">그대로</div></button>
              {rams.map((r) => <button key={r} onClick={() => setRam(r)} className={chip(ram === r)}><div className="font-bold">{mb(r)}</div><div className="text-xs text-muted">+{mb(r - pool.memoryMb)}</div></button>)}
            </div>
          )}
        </div>
        <div>
          <div className="mb-2 flex justify-between text-sm"><span className="text-muted">CPU</span><span>지금 <b>{pool.cpuPercent}%</b></span></div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {cpus.map((c) => <button key={c} onClick={() => setCpu(c)} className={chip(cpu === c)}><div className="font-bold">{c === pool.cpuPercent ? "그대로" : `${c}%`}</div>{c !== pool.cpuPercent && <div className="text-xs text-muted">+{c - pool.cpuPercent}%</div>}</button>)}
          </div>
        </div>

        <div className="rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)] p-5">
          <div className="text-xs font-semibold tracking-widest text-muted">추가금</div>
          <div className="mt-1 text-3xl font-extrabold">{price ? krw(price.krw) : "-"}</div>
          <div className="mt-1 text-sm text-muted">
            {quote && "error" in quote ? <span className="text-bad">{quote.error}</span> : price ? `남은 ${price.days}일만큼만 내요 · 만료일은 그대로` : "늘릴 만큼 골라 주세요"}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {METHODS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setMethod(id)} className={cx("rounded-xl border py-2.5 text-sm font-semibold transition", method === id ? "border-accent bg-accent/15 ring-2 ring-accent/40" : "border-line hover:bg-panel2")}>{label}</button>
          ))}
        </div>
        {method === "BANK_TRANSFER" && <Input placeholder="입금자명" value={depositor} onChange={(e) => setDepositor(e.target.value)} />}
        <Button className="w-full" loading={busy === "up"} disabled={!price || (method === "BANK_TRANSFER" && !depositor.trim())} onClick={() => run("up", async () => {
          const r = await api<{ id: string; status: string }>("/api/orders", { body: { type: "POOL_UPGRADE", method, payload: { poolId: pool.id, memoryMb: ram, cpuPercent: cpu }, depositorName: method === "BANK_TRANSFER" ? depositor : undefined } });
          onClose();
          if (r.status === "FULFILLED") { await done(); router.refresh(); toast.ok("사양을 늘렸어요."); } else router.push(`/orders/${r.id}`);
        })}>{price ? `${krw(price.krw)} 결제하기` : "결제하기"}</Button>
      </div>
    </Modal>
  );
}
