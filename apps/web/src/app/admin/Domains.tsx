"use client";
import { profit, type Margin, type Price } from "@aude/core/domainPrice";
import { api, dt, krw } from "@/lib/api";
import { Badge, Button, Loading, useAction, useApi } from "@/components/ui";

type Wait = { id: string; name: string; nameServers: string[]; createdAt: string };
/** 관리자: 손으로 등록할 도메인과, 끝(TLD)마다 얼마를 붙여 파는지 */
export function Domains() {
  const q = useApi<Wait[]>("/api/admin/zones"), p = useApi<{ rows: { tld: string; price: Price; live: boolean }[]; margin: Margin }>("/api/admin/zones?s=prices"), { busy, run } = useAction();
  if (!q.data || !p.data) return <Loading error={q.error ?? p.error} />;
  const { rows, margin: m } = p.data, live = rows.every((r) => r.live), cell = "px-4 py-3 text-right tabular-nums";
  return (
    <div className="space-y-8">
      <section><h3 className="font-bold">등록을 기다리는 도메인 {q.data.length}개</h3>
        {q.data.length > 0 && <ul className="mt-2 divide-y divide-line">{q.data.map((z) => <li key={z.id} className="flex flex-wrap items-center gap-4 py-3 text-sm"><b>{z.name}</b><span className="min-w-0 flex-1 truncate text-muted">{z.nameServers.join(", ")} · {dt(z.createdAt)}</span>{[1, 2, 3, 5].map((y) => <Button key={y} variant="ghost" loading={busy === z.id + y} onClick={() => void run(z.id + y, async () => { await api("/api/admin/zones", { body: { zoneId: z.id, years: y } }); await q.reload(); }, "등록 완료로 바꿨어요.")}>{y}년 등록함</Button>)}</li>)}</ul>}
      </section>
      <section><div className="flex flex-wrap items-center gap-3"><h3 className="font-bold">파는 가격</h3><Badge tone={live ? "ok" : "warn"}>{live ? "실제 원가" : "추정 원가 포함"}</Badge></div>
        <p className="mt-1 text-sm text-muted">원가에 {m.pct}%를 붙이고 적어도 {krw(m.won)}을 남겨요. 부가세 10%가 들어 있고, 결제 수수료는 빼지 않은 값이에요. 1달러 {krw(m.usd)}, 1유로 {krw(m.eur)}으로 계산해요.</p>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-line"><table className="w-full min-w-[680px] text-sm">
          <thead className="bg-white/[0.03] text-xs text-muted"><tr><th className="px-4 py-3 text-left">끝</th>{["첫해 원가", "첫해 판매", "남는 돈", "연장 원가", "연장 판매", "남는 돈"].map((x, i) => <th key={i} className="px-4 py-3 text-right">{x}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">{rows.map(({ tld, price: x }) => <tr key={tld}><td className="px-4 py-3 font-bold">.{tld}</td><td className={cell}>{krw(Math.round(x.cost.first))}</td><td className={cell}>{krw(x.first)}</td><td className={`${cell} text-ok`}>{krw(profit(x.first, x.cost.first))}</td><td className={cell}>{krw(Math.round(x.cost.next))}</td><td className={cell}>{krw(x.next)}</td><td className={`${cell} text-ok`}>{krw(profit(x.next, x.cost.next))}</td></tr>)}</tbody>
        </table></div>
      </section>
    </div>
  );
}
