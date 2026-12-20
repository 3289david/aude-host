"use client";
import Link from "next/link";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Badge, Button, Field, Input, Loading, Modal, Toggle, useApi, useAction, cx } from "@/components/ui";
import { monthlyCost, STORAGE_PRICE } from "@aude/core/s3/price";
import { BucketIcon, Head } from "./Head";
import { size } from "./size";

type B = { name: string; public: boolean; files: number; bytes: number; createdAt: string };
type D = { buckets: B[]; used: { bytes: number; files: number }; bill: { owed: number; unpaid: boolean; blocked: boolean; personal: boolean }; endpoint: string };
type Col = "name" | "files" | "bytes" | "createdAt";
export function Buckets() {
  const d = useApi<D>("/api/storage"), { busy, run } = useAction(), [mk, setMk] = useState(false), [f, setF] = useState({ name: "", public: false }), [q, setQ] = useState(""), [sort, setSort] = useState<[Col, 1 | -1]>(["name", 1]);
  if (!d.data) return <Loading error={d.error} />;
  const { buckets, used, bill } = d.data, [col, dir] = sort;
  const list = buckets.filter((b) => b.name.includes(q.trim().toLowerCase())).sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * dir);
  const th = (c: Col, label: string, cls = "") => <th scope="col" aria-sort={col === c ? (dir === 1 ? "ascending" : "descending") : undefined} className={cx("px-4 py-3 font-medium", cls)}><button className={cx("hover:text-white", col === c && "text-white")} onClick={() => setSort([c, col === c ? (dir === 1 ? -1 : 1) : 1])}>{label}{col === c && (dir === 1 ? " ↑" : " ↓")}</button></th>;
  return (
    <div className="mx-auto max-w-6xl">
      <Head endpoint={d.data.endpoint}><Button onClick={() => setMk(true)}>버킷 만들기</Button></Head>
      {bill.unpaid && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn/40 bg-warn/10 px-5 py-3.5"><span className="text-sm font-semibold">{bill.blocked ? "요금이 밀려서 새 파일을 올릴 수 없어요." : `요금 ${bill.owed.toLocaleString()}원이 밀려 있어요.`}{!bill.personal && " 워크스페이스 주인이 포인트를 충전하면 돼요."}</span>{bill.personal && <Link href="/points" className="rounded-full bg-white px-4 py-2 text-sm font-bold text-[#05060a]">포인트 충전</Link>}</div>}
      <dl className="mb-6 grid grid-cols-2 divide-line rounded-2xl border border-line bg-white/[0.02] lg:grid-cols-4 lg:divide-x">
        {[["버킷", `${buckets.length}개`], ["객체", `${used.files.toLocaleString()}개`], ["저장 용량", size(used.bytes)], ["한 달 요금", `${Math.round(monthlyCost(used.bytes)).toLocaleString()}원`]].map(([l, v]) => <div key={l} className="px-5 py-4"><dt className="text-xs text-muted">{l}</dt><dd className="mt-1 text-xl font-extrabold tabular-nums">{v}</dd></div>)}
      </dl>

      <section className="overflow-hidden rounded-2xl border border-line bg-white/[0.02]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><h2 className="font-bold">버킷 <span className="font-normal text-muted">({buckets.length})</span></h2><Input type="search" aria-label="버킷 찾기" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름으로 찾기" className="sm:!w-64" /></div>
        {!buckets.length ? <div className="px-6 py-16 text-center">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/img/domains/bucket.webp" alt="" className="mx-auto h-44" /><p className="mt-2 text-sm text-muted">아직 버킷이 없어요.</p><Button className="mt-5" onClick={() => setMk(true)}>버킷 만들기</Button></div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-white/[0.03] text-xs text-muted"><tr>{th("name", "이름", "pl-5")}<th scope="col" className="px-4 py-3 font-medium">접근</th>{th("files", "객체", "hidden text-right sm:table-cell")}{th("bytes", "크기", "text-right")}{th("createdAt", "만든 날", "hidden pr-5 text-right md:table-cell")}</tr></thead>
              <tbody className="divide-y divide-line">
                {list.map((b) => (
                  <tr key={b.name} className="relative transition hover:bg-white/[0.04]">
                    <td className="py-3.5 pl-5 pr-4"><Link href={`/storage/b/${b.name}`} className="flex items-center gap-3 font-semibold text-[#c4b5fd] after:absolute after:inset-0 hover:text-white"><BucketIcon className="h-5 w-5 shrink-0" /><span className="break-all">{b.name}</span></Link></td>
                    <td className="px-4"><Badge tone={b.public ? "warn" : "muted"}>{b.public ? "공개" : "비공개"}</Badge></td>
                    <td className="hidden px-4 text-right tabular-nums text-muted sm:table-cell">{b.files.toLocaleString()}</td>
                    <td className="whitespace-nowrap px-4 text-right tabular-nums">{size(b.bytes)}</td>
                    <td className="hidden whitespace-nowrap pl-4 pr-5 text-right text-muted md:table-cell">{dt(b.createdAt)}</td>
                  </tr>))}
                {!list.length && <tr><td colSpan={5} className="py-12 text-center text-muted">찾는 버킷이 없어요.</td></tr>}
              </tbody>
            </table>
          </div>)}
      </section>
      <p className="mt-3 text-xs text-muted">{bill.personal ? `${STORAGE_PRICE.freeGb}GB까지 무료이고, 그다음은 1GB에 한 달 ${STORAGE_PRICE.perGb}원이에요.` : `1GB에 한 달 ${STORAGE_PRICE.perGb}원이고, 워크스페이스 주인의 포인트에서 빠져요.`}</p>

      <Modal open={mk} onClose={() => setMk(false)} title="버킷 만들기">
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void run("mk", async () => { await api("/api/storage", { body: { do: "bucket", ...f } }); setMk(false); setF({ name: "", public: false }); await d.reload(); }, "만들었어요."); }}>
          <Field label="버킷 이름" hint="영문 소문자 · 숫자 · - 로 3자 이상. 나중에 못 바꿔요."><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.toLowerCase() })} placeholder="my-files" maxLength={63} /></Field>
          <Toggle checked={f.public} onChange={(v) => setF({ ...f, public: v })} label="누구나 읽을 수 있게 공개" />
          <Button className="w-full" loading={busy === "mk"} disabled={f.name.length < 3}>만들기</Button>
        </form>
      </Modal>
    </div>
  );
}
