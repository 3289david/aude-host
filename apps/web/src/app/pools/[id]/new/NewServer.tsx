"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { Button, Input, Loading, useApi, toast } from "@/components/ui";
import { Alloc, MIN, type Spec } from "../../alloc";
import { KINDS, freeOf, mb, cx, type Pool } from "../../shared";

type Egg = { id: string; name: string; category: string };

/** 사양 안에서 서버 만들기: 종류 → 템플릿 → 이름 → 배분, 한 화면 */
export function NewServer({ poolId }: { poolId: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const pools = useApi<Pool[]>("/api/pools");
  const eggs = useApi<Egg[]>("/api/eggs");
  const pool = pools.data?.find((p) => p.id === poolId);
  const free = pool ? freeOf(pool) : null;
  const [kind, setKind] = useState(sp.get("category") ?? "MINECRAFT");
  const [eggId, setEggId] = useState("");
  const [name, setName] = useState("");
  const [spec, setSpec] = useState<Spec | null>(null);
  const [busy, setBusy] = useState(false);
  const kindEggs = useMemo(() => (eggs.data ?? []).filter((e) => e.category === kind), [eggs.data, kind]);
  useEffect(() => { if (!kindEggs.some((e) => e.id === eggId)) setEggId(kindEggs[0]?.id ?? ""); }, [kindEggs, eggId]);
  useEffect(() => {
    if (free && !spec) setSpec({ memoryMb: Math.max(MIN.memoryMb, Math.min(2048, free.memoryMb)), cpuPercent: Math.max(MIN.cpuPercent, Math.min(100, free.cpuPercent)), diskMb: Math.max(MIN.diskMb, Math.min(10240, free.diskMb)) });
  }, [free, spec]);

  if (!pools.data || !eggs.data) return <Loading error={pools.error ?? eggs.error} />;
  if (!pool || !free || !spec) return <p className="text-muted">사양을 찾을 수 없어요. <Link href="/servers" className="underline">내 서버</Link></p>;

  const create = async () => {
    setBusy(true);
    try {
      const r = await api<{ id: string }>(`/api/pools/${poolId}/servers`, { body: { name, category: kind, eggId, ...spec } });
      router.push(`/servers/${r.id}`);
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const ok = !!name.trim() && !!eggId;

  return (
    <div className="space-y-8 pb-24">
      <div className="flex items-end justify-between gap-4">
        <div />
        <span className="text-sm text-muted">남은 사양 {mb(free.memoryMb)} · {free.cpuPercent}% · {mb(free.diskMb)}</span>
      </div>

      <section>
        <h2 className="mb-3 text-lg font-bold">어떤 서버를 만들까요?</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {KINDS.map((k) => (
            <button key={k.id} type="button" onClick={() => setKind(k.id)}
              className={cx("flex items-center gap-4 rounded-2xl border p-3 text-left transition", kind === k.id ? "border-accent bg-accent/10 ring-2 ring-accent/50" : "border-line bg-white/[0.03] hover:-translate-y-0.5 hover:border-white/25")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/img/thumb/${k.img}.webp`} alt="" className="h-16 w-20 shrink-0 rounded-xl object-cover" />
              <span className="min-w-0"><span className="block text-base font-bold">{k.name}</span><span className="mt-0.5 block text-xs leading-snug text-muted">{k.desc}</span></span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-muted">템플릿</h2>
        {kindEggs.length === 0 ? <p className="text-sm text-muted">준비된 템플릿이 없어요.</p> : (
          <div className="flex flex-wrap gap-2">
            {kindEggs.map((e) => (
              <button key={e.id} type="button" onClick={() => setEggId(e.id)}
                className={cx("rounded-full border px-4 py-2 text-sm font-semibold transition", eggId === e.id ? "border-accent bg-accent text-white" : "border-line hover:bg-panel2")}>{e.name}</button>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-muted">이름</h2>
        <Input className="auth-input max-w-md" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="우리 야생 서버" />
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-muted">배분</h2>
        <Alloc value={spec} onChange={setSpec} max={free} />
      </section>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <span className="text-sm text-muted">{mb(spec.memoryMb)} · {spec.cpuPercent}% · {mb(spec.diskMb)}</span>
          <div className="flex gap-2"><Link href="/servers" className="rounded-full border border-line px-5 py-2.5 text-sm">취소</Link><Button loading={busy} disabled={!ok} onClick={create}>만들기</Button></div>
        </div>
      </div>
    </div>
  );
}
