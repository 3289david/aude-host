"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { Badge, Button, Field, Input, Loading, Modal, Toggle, useApi, useAction } from "@/components/ui";
import { monthlyCost, STORAGE_PRICE } from "@aude/core/s3/price";
import { size } from "./size";

type D = { buckets: { name: string; public: boolean; files: number; bytes: number }[]; used: { bytes: number; files: number }; bill: { owed: number; unpaid: boolean; blocked: boolean } };
export function Buckets() {
  const d = useApi<D>("/api/storage"), { busy, run } = useAction(), [mk, setMk] = useState(false), [f, setF] = useState({ name: "", public: false });
  if (!d.data) return <Loading error={d.error} />;
  const { buckets, used, bill } = d.data;
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><h1 className="text-3xl font-extrabold tracking-tight">저장소</h1><div className="flex flex-wrap gap-2">{[["/storage/sites", "내 도메인으로 열기"], ["/storage/keys", "액세스 키"]].map(([h, l]) => <Link key={h} href={h!} className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold transition hover:border-white/40">{l}</Link>)}<Button onClick={() => setMk(true)}>저장소 만들기</Button></div></div>
      {bill.unpaid && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-warn/40 bg-warn/10 px-6 py-4"><span className="font-semibold">{bill.blocked ? "요금이 밀려서 새 파일을 올릴 수 없어요." : `요금 ${bill.owed.toLocaleString()}원이 밀려 있어요.`}</span><Link href="/points" className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a]">포인트 충전</Link></div>}
      <div className="mb-6 grid grid-cols-2 gap-3">{[["쓰는 용량", size(used.bytes), `${used.files.toLocaleString()}개`], ["한 달 요금", `${Math.round(monthlyCost(used.bytes)).toLocaleString()}원`, `${STORAGE_PRICE.freeGb}GB 무료, 그다음 1GB에 ${STORAGE_PRICE.perGb}원`]].map(([l, v, n]) => <div key={l} className="rounded-3xl border border-line bg-white/[0.03] p-5"><div className="text-sm text-muted">{l}</div><div className="mt-1 text-2xl font-extrabold tracking-tight">{v}</div><div className="mt-0.5 text-sm text-muted">{n}</div></div>)}</div>
      {buckets.length ? <ul className="stagger grid gap-3 sm:grid-cols-2">{buckets.map((b) => <li key={b.name}><Link href={`/storage/b/${b.name}`} className="flex items-center gap-4 rounded-2xl border border-line bg-white/[0.03] p-5 transition hover:-translate-y-0.5 hover:border-accent/50"><span className="min-w-0 flex-1"><span className="block truncate text-lg font-bold">{b.name}</span><span className="text-sm text-muted">{b.files.toLocaleString()}개 · {size(b.bytes)}</span></span>{b.public && <Badge tone="warn">공개</Badge>}</Link></li>)}</ul> : <div className="rounded-3xl border border-dashed border-line p-14 text-center text-sm text-muted">아직 저장소가 없어요.</div>}
      <Modal open={mk} onClose={() => setMk(false)} title="저장소 만들기"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run("mk", async () => { await api("/api/storage", { body: { do: "bucket", ...f } }); setMk(false); setF({ name: "", public: false }); await d.reload(); }, "만들었어요."); }}><Field label="이름 (영문 소문자, 숫자, -)"><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.toLowerCase() })} placeholder="my-files" maxLength={63} /></Field><Toggle checked={f.public} onChange={(v) => setF({ ...f, public: v })} label="누구나 링크로 보기" /><Button className="w-full" loading={busy === "mk"} disabled={f.name.length < 3}>만들기</Button></form></Modal>
    </div>
  );
}
