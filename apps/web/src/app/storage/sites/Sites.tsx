"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Field, Input, Loading, Modal, Select, Toggle, useApi, useAction, ask } from "@/components/ui";

type D = { sites: { id: string; hostname: string; prefix: string; spa: boolean; bucket: string; zoneId: string }[]; zones: { id: string; name: string }[]; buckets: string[] };
/** 저장소에 올린 파일을 내 도메인으로 연다 */
export function Sites() {
  const d = useApi<D>("/api/domain-sites"), { busy, run } = useAction(), [mk, setMk] = useState(false), [f, setF] = useState({ zoneId: "", name: "", bucket: "", prefix: "", spa: false });
  if (!d.data) return <Loading error={d.error} />;
  const { sites, zones, buckets } = d.data, zone = zones.find((z) => z.id === f.zoneId) ?? zones[0], bucket = f.bucket || buckets[0] || "", need = !zones.length ? { text: "먼저 도메인을 연결해 주세요.", href: "/domains", go: "도메인 연결하러 가기" } : !buckets.length ? { text: "먼저 저장소를 만들고 index.html을 올려 주세요.", href: "/storage", go: "저장소" } : null;
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-extrabold tracking-tight">사이트</h1><p className="mt-1 text-muted">저장소의 파일을 내 도메인으로 열어요.</p></div>{!need && <Button onClick={() => setMk(true)}>사이트 만들기</Button>}</div>
      {sites.length > 0 ? (
        <ul className="stagger divide-y divide-line rounded-3xl border border-line bg-white/[0.02] px-6">{sites.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4">
            <div className="min-w-0 flex-1"><a href={`https://${s.hostname}`} target="_blank" rel="noopener noreferrer" className="block truncate text-lg font-bold hover:text-accent">{s.hostname}</a><Link href={`/storage/b/${s.bucket}`} className="text-sm text-muted hover:text-white">{s.bucket}{s.prefix && ` / ${s.prefix.replace(/\/$/, "")}`}</Link></div>
            <Toggle checked={s.spa} onChange={(v) => void run(s.id, async () => { await api("/api/domain-sites", { method: "PATCH", body: { id: s.id, spa: v } }); await d.reload(); }, "바꿨어요.")} label="모든 주소를 index.html로" />
            <button className="text-sm text-muted hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`${s.hostname} 연결을 끊을까요? 저장소의 파일은 그대로 남아요.`)) await run(s.id, async () => { await api("/api/domain-sites", { method: "DELETE", body: { id: s.id } }); await d.reload(); }, "연결을 끊었어요."); })()}>끊기</button>
          </li>))}
        </ul>
      ) : <div className="rounded-3xl border border-dashed border-line p-14 text-center"><p className="text-muted">{need?.text ?? "아직 사이트가 없어요."}</p>{need && <Link href={need.href} className="mt-4 inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a]">{need.go}</Link>}</div>}
      <Modal open={mk} onClose={() => setMk(false)} title="사이트 만들기">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run("mk", async () => { await api("/api/domain-sites", { body: { ...f, zoneId: zone!.id, bucket } }); setMk(false); setF({ zoneId: "", name: "", bucket: "", prefix: "", spa: false }); await d.reload(); }, "연결했어요. 몇 분 안에 열려요."); }}>
          <div className="grid grid-cols-2 gap-3"><Field label="앞에 붙일 이름"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="비우면 도메인 그대로" maxLength={200} /></Field><Field label="도메인"><Select aria-label="도메인" value={zone?.id ?? ""} onChange={(e) => setF({ ...f, zoneId: e.target.value })}>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Select></Field></div>
          <div className="grid grid-cols-2 gap-3"><Field label="저장소"><Select aria-label="저장소" value={bucket} onChange={(e) => setF({ ...f, bucket: e.target.value })}>{buckets.map((b) => <option key={b}>{b}</option>)}</Select></Field><Field label="폴더"><Input value={f.prefix} onChange={(e) => setF({ ...f, prefix: e.target.value })} placeholder="비우면 전체" maxLength={300} /></Field></div>
          <Toggle checked={f.spa} onChange={(v) => setF({ ...f, spa: v })} label="모든 주소를 index.html로 (React, Vue)" />
          <p className="text-sm text-muted">고른 저장소나 폴더의 파일은 누구나 볼 수 있어요.</p>
          <div className="flex justify-end"><Button type="submit" loading={busy === "mk"}>연결</Button></div>
        </form>
      </Modal>
    </div>
  );
}
