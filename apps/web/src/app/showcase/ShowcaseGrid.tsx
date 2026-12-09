"use client";
import { useMemo, useState } from "react";
import { cx } from "@/components/ui";

type Entry = {
  name: string; description: string; tags: string[]; address: string | null; bedrock: boolean;
  mapSlug: string | null; discordInvite: string | null; statusSlug: string | null;
  status: { online: number; max: number; version: string | null; motd: string; favicon: string | null } | null;
};

export function ShowcaseGrid({ list }: { list: Entry[] }) {
  const [tag, setTag] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const tags = useMemo(() => [...new Set(list.flatMap((s) => s.tags))], [list]);
  const shown = tag ? list.filter((s) => s.tags.includes(tag)) : list;
  const copy = async (a: string) => { try { await navigator.clipboard.writeText(a); setCopied(a); setTimeout(() => setCopied(null), 1500); } catch { /* 무시 */ } };
  return (
    <>
      {tags.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-1.5">
          <button onClick={() => setTag(null)} className={cx("rounded-full border px-3.5 py-1.5 text-sm", !tag ? "border-accent bg-accent/20" : "border-line text-muted hover:text-white")}>전체</button>
          {tags.map((x) => <button key={x} onClick={() => setTag(x)} className={cx("rounded-full border px-3.5 py-1.5 text-sm", tag === x ? "border-accent bg-accent/20" : "border-line text-muted hover:text-white")}>{x}</button>)}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((s) => (
          <article key={s.name + s.address} className="flex flex-col rounded-3xl border border-line bg-white/[0.03] p-5">
            <div className="flex items-start gap-3">
              {s.status?.favicon
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={s.status.favicon} alt="" className="h-12 w-12 shrink-0 rounded-xl [image-rendering:pixelated]" />
                : <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#3b6b2a] text-xl">⛏</div>}
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-lg font-bold">{s.name}</h3>
                <div className="mt-0.5 flex items-center gap-2 text-sm">
                  {s.status
                    ? <><i className="h-2 w-2 rounded-full bg-emerald-400" /><span className="font-semibold text-[#a3e68c]">{s.status.online}</span><span className="text-muted">/ {s.status.max}명</span>{s.status.version && <span className="truncate text-muted">· {s.status.version}</span>}</>
                    : <><i className="h-2 w-2 rounded-full bg-white/25" /><span className="text-muted">꺼져 있음</span></>}
                </div>
              </div>
            </div>
            <p className="mt-3 flex-1 whitespace-pre-wrap text-[15px] leading-relaxed text-white/85">{s.description}</p>
            {(s.tags.length > 0 || s.bedrock) && (
              <div className="mt-3 flex flex-wrap gap-1">
                {s.tags.map((x) => <span key={x} className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs text-muted">{x}</span>)}
                {s.bedrock && !s.tags.includes("베드락 가능") && <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs text-muted">베드락 가능</span>}
              </div>
            )}
            {s.address && (
              <button onClick={() => void copy(s.address!)} className="mt-4 flex items-center justify-between gap-2 rounded-2xl bg-black/30 px-4 py-2.5 text-left transition hover:bg-black/50">
                <code className="truncate text-sm">{s.address}</code>
                <span className={cx("shrink-0 text-xs font-bold", copied === s.address ? "text-ok" : "text-accent")}>{copied === s.address ? "복사했어요" : "주소 복사"}</span>
              </button>
            )}
            {(s.discordInvite || s.mapSlug || s.statusSlug) && (
              <div className="mt-3 flex flex-wrap gap-3 text-sm">
                {s.discordInvite && <a href={s.discordInvite} target="_blank" rel="noopener noreferrer nofollow" className="text-[#8d97ff] hover:underline">디스코드</a>}
                {s.mapSlug && <a href={`/map/${s.mapSlug}`} target="_blank" className="text-muted hover:text-white">실시간 지도</a>}
                {s.statusSlug && <a href={`/status/${s.statusSlug}`} target="_blank" className="text-muted hover:text-white">가동률</a>}
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
