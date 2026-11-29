"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { Loading, useApi, toast } from "@/components/ui";
import { Alloc, MIN, type Spec } from "../../alloc";
import { KINDS, MAKEABLE, freeOf, mb, cx, type Pool } from "../../shared";

type Egg = { id: string; name: string; category: string };
const STEPS = ["종류", "템플릿", "이름", "배분"] as const;
const TITLE = ["어떤 서버를 만들까요?", "어떤 템플릿으로 할까요?", "이름을 지어 주세요", "얼마나 나눠 줄까요?"];

/** 사양 안에서 서버 만들기: 종류 → 템플릿 → 이름 → 배분, 한 단계씩 다른 화면 */
export function NewServer({ poolId }: { poolId: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const pools = useApi<Pool[]>("/api/pools");
  const eggs = useApi<Egg[]>("/api/eggs");
  const pool = pools.data?.find((p) => p.id === poolId);
  const free = pool ? freeOf(pool) : null;

  // 단계 · 종류 · 템플릿은 주소에 둔다: 새로고침 · 뒤로 가기에도 그대로
  const step = Math.min(4, Math.max(1, Number(sp.get("step") ?? 1)));
  const kind = sp.get("category") ?? "";
  const eggId = sp.get("egg") ?? "";
  const go = (next: number, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams(sp.toString());
    q.set("step", String(next));
    for (const [k, v] of Object.entries(extra)) q.set(k, v);
    router.push(`?${q.toString()}`, { scroll: false });
  };

  const [name, setName] = useState("");
  const [spec, setSpec] = useState<Spec | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const kindEggs = useMemo(() => (eggs.data ?? []).filter((e) => e.category === kind), [eggs.data, kind]);
  const k = KINDS.find((x) => x.id === kind);
  const egg = kindEggs.find((e) => e.id === eggId);

  useEffect(() => {
    if (free && !spec) setSpec({ memoryMb: Math.max(MIN.memoryMb, Math.min(2048, free.memoryMb)), cpuPercent: Math.max(MIN.cpuPercent, Math.min(100, free.cpuPercent)), diskMb: Math.max(MIN.diskMb, Math.min(10240, free.diskMb)) });
  }, [free, spec]);
  useEffect(() => {
    // 단계가 바뀌면 단계 표시줄이 화면 위에 오게
    const el = topRef.current;
    if (el && el.getBoundingClientRect().top < 64) el.scrollIntoView({ behavior: "smooth", block: "start" });
    if (step === 3) nameRef.current?.focus({ preventScroll: true });
  }, [step]);
  // 앞 단계를 안 고르고 주소로 바로 들어오면 빠진 단계로 돌려보낸다
  useEffect(() => {
    if (!eggs.data) return;
    if (step > 1 && !k) go(1);
    else if (step > 2 && !egg) go(2);
    else if (step > 3 && !name.trim()) go(3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, k, egg, eggs.data]);

  if (!pools.data || !eggs.data) return <Loading error={pools.error ?? eggs.error} />;
  if (!pool || !free || !spec) return <p className="text-muted">사양을 찾을 수 없어요. <Link href="/servers" className="underline">내 서버</Link></p>;

  const create = async () => {
    setBusy(true);
    try {
      const r = await api<{ id: string }>(`/api/pools/${poolId}/servers`, { body: { name: name.trim(), category: kind, eggId, ...spec } });
      router.push(`/servers/${r.id}`);
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  const canNext = step === 1 ? !!k : step === 2 ? !!egg : step === 3 ? !!name.trim() : true;
  const next = () => { if (!canNext) return; if (step < 4) go(step + 1); else void create(); };
  const done = (i: number) => (i === 1 ? !!k : i === 2 ? !!egg : i === 3 ? !!name.trim() : false);

  return (
    <div ref={topRef} className="mx-auto max-w-4xl scroll-mt-24 pb-28">
      {/* 단계 표시: 지난 단계는 눌러서 돌아갈 수 있다 */}
      <div className="mb-10 grid grid-cols-4 gap-2">
        {STEPS.map((label, i) => {
          const n = i + 1;
          const can = n < step || (n > step && [...Array(n - 1)].every((_, j) => done(j + 1)));
          return (
            <button key={label} disabled={!can && n !== step} onClick={() => can && go(n)} className="group text-left disabled:cursor-default">
              <div className={cx("h-1.5 rounded-full transition", n <= step ? "bg-gradient-to-r from-accent to-[#c4b2ff]" : "bg-white/10")} />
              <div className={cx("mt-2 text-xs font-semibold transition", n === step ? "text-white" : n < step ? "text-muted group-hover:text-white" : "text-muted/50")}>
                {n}. {label}{n < step && <span className="ml-1 font-normal text-muted">· {n === 1 ? k?.name : n === 2 ? egg?.name : name}</span>}
              </div>
            </button>
          );
        })}
      </div>

      <div key={step} className="tab-in-r">
        <h2 className="mb-6 text-2xl font-extrabold tracking-tight md:text-3xl">{TITLE[step - 1]}</h2>

        {step === 1 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MAKEABLE.map((x) => (
              <button key={x.id} type="button" onClick={() => go(2, { category: x.id, ...(x.id !== kind ? { egg: "" } : {}) })}
                className={cx("group overflow-hidden rounded-3xl border text-left transition hover:-translate-y-0.5", kind === x.id ? "border-accent ring-2 ring-accent/50" : "border-line bg-white/[0.03] hover:border-accent/60")}>
                <div className="overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/img/thumb/${x.img}.webp`} alt="" className="aspect-[16/9] w-full object-cover transition duration-500 group-hover:scale-105" />
                </div>
                <div className="px-5 py-4">
                  <div className="text-lg font-bold">{x.name}</div>
                  <div className="mt-0.5 text-sm text-muted">{x.desc}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        {step === 2 && (kindEggs.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center text-sm text-muted">준비된 템플릿이 없어요. <button onClick={() => go(1)} className="text-accent hover:underline">다른 종류 고르기</button></div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {kindEggs.map((e) => (
              <button key={e.id} type="button" onClick={() => go(3, { egg: e.id })}
                className={cx("flex items-center gap-4 rounded-3xl border p-4 text-left transition hover:-translate-y-0.5", eggId === e.id ? "border-accent bg-accent/10 ring-2 ring-accent/50" : "border-line bg-white/[0.03] hover:border-accent/60")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {k && <img src={`/img/thumb/${k.img}.webp`} alt="" className="h-14 w-16 shrink-0 rounded-2xl object-cover" />}
                <span className="min-w-0 flex-1 text-lg font-bold">{e.name}</span>
                <span className="text-muted">→</span>
              </button>
            ))}
          </div>
        ))}

        {step === 3 && (
          <div className="flex items-center gap-4 rounded-3xl border border-white/15 bg-white/[0.04] p-2 pl-6 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/25">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {k && <img src={`/img/thumb/${k.img}.webp`} alt="" className="h-12 w-14 shrink-0 rounded-xl object-cover" />}
            <input ref={nameRef} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") next(); }}
              placeholder={kind === "MINECRAFT" ? "우리 야생 서버" : kind === "DISCORD_BOT" ? "내 디스코드 봇" : "내 서버"}
              className="min-w-0 flex-1 bg-transparent py-4 text-2xl font-bold outline-none placeholder:text-white/25" />
          </div>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <p className="text-sm text-muted">남은 사양 {mb(free.memoryMb)} · CPU {free.cpuPercent}% · {mb(free.diskMb)}</p>
            <Alloc value={spec} onChange={setSpec} max={free} />
            <div className="flex items-center gap-4 rounded-3xl border border-line bg-[radial-gradient(60%_120%_at_0%_0%,rgba(139,107,255,.18),transparent)] p-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {k && <img src={`/img/thumb/${k.img}.webp`} alt="" className="h-14 w-16 shrink-0 rounded-2xl object-cover" />}
              <div className="min-w-0">
                <div className="truncate text-lg font-bold">{name}</div>
                <div className="text-sm text-muted">{k?.name} · {egg?.name} · {mb(spec.memoryMb)} · CPU {spec.cpuPercent}% · {mb(spec.diskMb)}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/85 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-3">
          {step > 1 ? <button onClick={() => router.back()} className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-white/40">이전</button>
            : <Link href="/servers" className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-white/40">취소</Link>}
          <span className="text-sm text-muted">{step} / 4</span>
          {step === 1 ? <span className="w-[72px]" /> : (
            <button disabled={!canNext || busy} onClick={next} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40">
              {step === 4 ? (busy ? "만드는 중…" : "만들기") : "다음"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
