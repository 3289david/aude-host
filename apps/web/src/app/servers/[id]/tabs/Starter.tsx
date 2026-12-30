"use client";
// 추천 플러그인: 큰 카드로 고르기 (설치 화면과 플러그인 메뉴가 같이 쓴다)
import { useState } from "react";
import { api } from "@/lib/api";
import { Loading, useApi, cx, toast, ask } from "@/components/ui";
import { FloatArt, Blocks } from "@/components/Motion";
import type { TabProps } from "../types";

export type StarterData = { version: string | null; installed: string[]; sets: { id: string; name: string; why: string; slugs: string[] }[]; items: { slug: string; name: string; why: string; icon: string | null; /** 이것이 있어야 도는 플러그인 */ usedBy?: string[] }[] };
export type StarterResult = { slug: string; name: string; ok: boolean; reason?: string };
const SET_ART: Record<string, string> = { survival: "/img/landing/domain.webp", economy: "/img/order/paid.webp", build: "/img/servers/empty.webp" };

/** 켜고 끄는 큰 카드 한 장 */
export function PickCard({ on, onClick, name, why, icon, badge, disabled }: { on: boolean; onClick: () => void; name: string; why: string; icon?: React.ReactNode; badge?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={name} disabled={disabled} onClick={onClick}
      className={cx("flex w-full items-center gap-4 rounded-3xl border-2 p-4 text-left transition md:p-5", on ? "border-accent bg-accent/10" : "border-line bg-white/[0.02] hover:border-white/30", disabled && "opacity-60")}>
      {icon}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-lg font-bold">{name}{badge && <span className="rounded-full bg-ok/20 px-2.5 py-0.5 text-xs font-semibold text-ok">{badge}</span>}</span>
        <span className="mt-0.5 block text-sm text-muted">{why}</span>
      </span>
      <span className={cx("relative h-9 w-16 shrink-0 rounded-full transition", on ? "bg-accent" : "bg-white/15")} aria-hidden><span className={cx("absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all", on ? "left-8" : "left-1")} /></span>
    </button>
  );
}

export function StarterPick({ data, value, onChange, onRemove, busy }: { data: StarterData; value: string[]; onChange: (v: string[]) => void; /** 설치된 것을 끄면 삭제 */ onRemove?: (slug: string) => void; busy?: string | null }) {
  const have = new Set(data.installed);
  const set = data.sets.find((x) => x.slugs.length === value.length && x.slugs.every((y) => value.includes(y)));
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {data.sets.map((x) => (
          <button key={x.id} type="button" aria-pressed={set?.id === x.id} onClick={() => onChange(set?.id === x.id ? [] : x.slugs)}
            className={cx("group rounded-3xl border-2 p-4 text-center transition hover:-translate-y-0.5", set?.id === x.id ? "border-accent bg-accent/10" : "border-line bg-white/[0.02] hover:border-white/30")}>
            <FloatArt src={SET_ART[x.id] ?? "/img/variant/modpack.webp"} className="mx-auto h-28 w-28" />
            <span className="block text-xl font-extrabold">{x.name}</span><span className="mt-1 block text-sm text-muted">{x.why}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {data.items.map((x) => (
          <PickCard key={x.slug} name={x.name} why={x.why} on={have.has(x.slug) || value.includes(x.slug)} disabled={busy === x.slug || (have.has(x.slug) && !onRemove)} badge={busy === x.slug ? "삭제하는 중" : have.has(x.slug) ? "설치됨" : undefined}
            onClick={() => have.has(x.slug) ? onRemove?.(x.slug) : onChange(value.includes(x.slug) ? value.filter((y) => y !== x.slug) : [...value, x.slug])}
            // eslint-disable-next-line @next/next/no-img-element
            icon={x.icon ? <img src={x.icon} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-2xl bg-white/5 object-cover" /> : <span className="h-14 w-14 shrink-0 rounded-2xl bg-white/10" />} />
        ))}
      </div>
    </div>
  );
}

/** 플러그인 메뉴의 "추천": 고르고 한 번 누르면 설치 · 세팅까지 */
export function Starter({ s }: TabProps) {
  const d = useApi<StarterData>(`/api/servers/${s.id}/mc/starter`);
  const [pick, setPick] = useState<string[]>([]);
  const [now, setNow] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [res, setRes] = useState<StarterResult[] | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  const data = d.data, todo = pick.filter((x) => !data.installed.includes(x));
  const go = async () => {
    const all: StarterResult[] = [];
    for (const slug of todo) {
      setNow(data.items.find((x) => x.slug === slug)?.name ?? slug);
      try { all.push(...(await api<{ results: StarterResult[] }>(`/api/servers/${s.id}/mc/starter`, { body: { slugs: [slug] } })).results); }
      catch (e) { all.push({ slug, name: data.items.find((x) => x.slug === slug)?.name ?? slug, ok: false, reason: e instanceof Error ? e.message : undefined }); }
    }
    setNow(null); setPick([]);
    setRes(all.filter((r, i) => all.findIndex((x) => x.slug === r.slug) === i && r.reason !== "이미 있어요"));
    await d.reload();
  };
  const remove = async (slug: string) => {
    const me = data.items.find((x) => x.slug === slug)!, also = data.items.filter((x) => data.installed.includes(x.slug) && me.usedBy?.includes(x.slug));
    if (also.length && !(await ask.confirm(`${also.map((x) => x.name).join(", ")} 도 함께 삭제돼요. 계속할까요?`))) return;
    setGone(slug);
    try { await api(`/api/servers/${s.id}/mc/starter`, { method: "DELETE", body: { slug } }); await d.reload(); toast.ok("삭제했어요. 서버를 다시 켜면 적용돼요."); }
    catch (e) { toast.err(e); } finally { setGone(null); }
  };
  const restart = async () => { try { await api(`/api/servers/${s.id}/power`, { body: { action: "restart" } }); toast.ok("다시 켜는 중이에요."); setRes(null); } catch (e) { toast.err(e); } };
  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">선택하면 서버 버전에 맞게 설치하고 기본 설정까지 해요.{data.version && ` 현재 버전 ${data.version}`}</p>
      {res && (
        <div className="space-y-2 rounded-3xl border border-line bg-white/[0.03] p-5">
          {res.map((r) => <div key={r.slug} className="flex items-start gap-3 text-base"><b className={r.ok ? "text-ok" : "text-bad"}>{r.ok ? "✓" : "!"}</b><span><b>{r.name}</b>{r.reason && <span className="ml-2 text-sm text-muted">{r.reason}</span>}</span></div>)}
          {res.some((r) => r.ok) && s.permissions.power && <button onClick={() => void restart()} className="mt-2 w-full rounded-2xl bg-ok py-4 text-lg font-bold text-[#05060a]">재시작하고 적용</button>}
        </div>
      )}
      <StarterPick data={data} value={pick} onChange={setPick} onRemove={s.permissions.plugins ? (x) => void remove(x) : undefined} busy={gone} />
      {(todo.length > 0 || now) && (
        <div className="sticky bottom-3 z-20 flex items-center justify-between gap-4 rounded-3xl border border-accent/50 bg-[#14121f] p-3 pl-6 shadow-2xl">
          {now ? <><span className="min-w-0 truncate text-base font-bold">{now} 받는 중…</span><Blocks className="mr-3" /></>
            : <><span className="text-base font-bold">{todo.length}개 선택</span><button onClick={() => void go()} className="rounded-2xl bg-white px-7 py-3.5 text-base font-bold text-[#05060a] transition hover:-translate-y-px">설치하기</button></>}
        </div>
      )}
    </div>
  );
}
