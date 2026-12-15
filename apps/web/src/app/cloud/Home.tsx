"use client";
import Link from "next/link";
import { useState } from "react";
import { Input, Loading, useApi } from "@/components/ui";
import { CloudIcon } from "./Icon";
import { SERVICES, size } from "./services";

type Sum = { storage: { bytes: number; files: number }; crons: number; queues: number; waiting: number; kv: number; secrets: number; monitors: number; down: number; logs: number; keys: number; limits: Record<string, number> };
export function Home() {
  const d = useApi<Sum>("/api/cloud"), [q, setQ] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  const s = d.data, L = s.limits;
  const use: Record<string, [string, number]> = {
    storage: [`${size(s.storage.bytes)} / ${size(L.storageMb! * 1048576)}`, s.storage.bytes / (L.storageMb! * 1048576)], data: [`${s.kv.toLocaleString()} / ${L.kv!.toLocaleString()}`, s.kv / L.kv!], secrets: [`${s.secrets} / ${L.secrets}`, s.secrets / L.secrets!], keys: [`${s.keys} / ${L.keys}`, s.keys / L.keys!],
    cron: [`${s.crons} / ${L.crons}`, s.crons / L.crons!], queue: [s.waiting ? `${s.waiting.toLocaleString()}개 대기` : `${s.queues} / ${L.queues}`, s.queues / L.queues!], monitor: [s.down ? `${s.down}개 멈춤` : `${s.monitors} / ${L.monitors}`, s.monitors / L.monitors!], logs: [`${s.logs.toLocaleString()} / ${L.logs!.toLocaleString()}`, s.logs / L.logs!],
  };
  const list = SERVICES.filter((x) => `${x.name}${x.desc}${x.id}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4"><h1 className="text-3xl font-extrabold tracking-tight">클라우드</h1><Input aria-label="서비스 검색" value={q} onChange={(e) => setQ(e.target.value)} placeholder="서비스 검색" className="!w-64" /></div>
      {["저장", "자동화", "관찰", "보안"].map((g) => { const items = list.filter((x) => x.group === g); return items.length > 0 && (
        <section key={g} className="mb-8"><h2 className="mb-3 text-sm font-bold text-muted">{g}</h2>
          <div className="stagger grid gap-3 sm:grid-cols-2">{items.map((x) => { const [label, r] = use[x.id]!; const bad = x.id === "monitor" && s.down > 0; return (
            <Link key={x.id} href={`/cloud/${x.id}`} className="group rounded-3xl border border-line bg-white/[0.03] p-5 transition hover:-translate-y-0.5 hover:border-accent/50">
              <div className="flex items-center gap-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent/15 text-[#c4b5fd]"><CloudIcon name={x.icon} /></span><span className="min-w-0 flex-1"><span className="block text-lg font-bold">{x.name}</span><span className="block text-sm text-muted">{x.desc}</span></span></div>
              <div className="mt-4 flex items-center gap-3"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, r * 100)}%` }} /></div><span className={`text-xs ${bad ? "font-bold text-bad" : "text-muted"}`}>{label}</span></div>
            </Link>); })}</div></section>); })}
      {!list.length && <p className="py-16 text-center text-sm text-muted">찾는 서비스가 없어요.</p>}
    </div>
  );
}
