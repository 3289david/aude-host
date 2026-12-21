"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Input, Loading, Toggle, Copy, useApi, useAction, ask } from "@/components/ui";

type D = { base: string | null; max: number; sites: { id: string; hostname: string; spa: boolean; bucket: string }[] };

/** 무료 웹호스팅: 이름만 정하면 주소가 생기고, 파일은 저장소에 올린다 */
export function WebSites() {
  const d = useApi<D>("/api/web-sites");
  const { busy, run } = useAction();
  const [name, setName] = useState(""), [spa, setSpa] = useState(false);
  if (!d.data) return <Loading error={d.error} />;
  const { base, max, sites } = d.data;
  const clean = name.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">무료 웹사이트</h1>
        <p className="mt-2 text-muted">HTML · CSS · JS 로 만든 사이트를 무료로 올려요.</p>
      </header>

      {!base ? <p className="rounded-2xl border border-line p-5 text-sm text-muted">무료 웹호스팅은 곧 열어요.</p> : sites.length < max && (
        <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
          <h2 className="font-bold">새 사이트</h2>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Input className="!w-48" value={name} onChange={(e) => setName(e.target.value)} placeholder="my-site" maxLength={32} />
            <span className="text-sm text-muted">.{base}</span>
          </div>
          <div className="mt-3"><Toggle checked={spa} onChange={setSpa} label="React · Vue 같은 앱 (모든 주소를 index.html 로)" /></div>
          <Button className="mt-4" loading={busy === "new"} disabled={clean.length < 3} onClick={() => run("new", async () => { await api("/api/web-sites", { body: { name: clean, spa } }); setName(""); await d.reload(); }, "사이트를 만들었어요. 파일을 올려 주세요.")}>만들기</Button>
        </section>
      )}

      {sites.map((s) => (
        <section key={s.id} className="rounded-3xl border border-line bg-white/[0.02] p-6">
          <div className="flex flex-wrap items-center gap-2"><a href={`https://${s.hostname}`} target="_blank" rel="noopener" className="min-w-0 truncate text-lg font-bold hover:text-accent">{s.hostname}</a><Copy text={`https://${s.hostname}`} /></div>
          <p className="mt-1 text-sm text-muted">index.html 을 맨 위에 두면 첫 화면이 돼요.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/storage/b/${s.bucket}`} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a]">파일 올리기</Link>
            <a href={`https://${s.hostname}`} target="_blank" rel="noopener" className="rounded-full border border-line px-5 py-2 text-sm font-semibold hover:bg-white/5">사이트 열기</a>
            <button className="ml-auto text-xs text-muted hover:text-bad" onClick={() => void (async () => { if (!(await ask.confirm(`${s.hostname} 를 닫을까요? 올린 파일은 저장소에 남아요.`))) return; await run(s.id, async () => { await api("/api/web-sites", { method: "DELETE", body: { id: s.id } }); await d.reload(); }, "사이트를 닫았어요."); })()}>사이트 닫기</button>
          </div>
        </section>
      ))}
    </div>
  );
}
