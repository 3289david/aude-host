"use client";
import { navTo } from "@/components/TopLoader";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, krw, mb, dt } from "@/lib/api";
import { Button, Card, Input, Select, Field, useAction } from "@/components/ui";
import { OpenPromo } from "@/components/OpenPromo";
import type { TabProps } from "../types";

type Voucher = { id: string; memoryMb: number; diskMb: number; cpuPercent: number; days: number; appliedTo: string | null; expiresAt: string | null };

export function Billing({ s, reload }: TabProps) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [method, setMethod] = useState("BANK_TRANSFER");
  const [depositor, setDepositor] = useState("");
  const [coupon, setCoupon] = useState("");
  const left = Math.ceil((new Date(s.expiresAt).getTime() - Date.now()) / 86400000);

  const order = (type: "RENEWAL" | "UPGRADE", extra: Record<string, unknown>) => run(type, async () => {
    if (type === "UPGRADE") {
      const r = await api<{ orderId: string; status: string }>(`/api/servers/${s.id}/plan`, { body: { ...extra, method, depositorName: depositor || undefined, couponCode: coupon || undefined } });
      if (r.status === "FULFILLED") { await reload(); return; }
      navTo(router, `/orders/${r.orderId}`);
    } else {
      const r = await api<{ id: string; status: string }>("/api/orders", { body: { type, method, payload: { serverId: s.id }, depositorName: depositor || undefined, couponCode: coupon || undefined } });
      if (r.status === "FULFILLED") { await reload(); return; }
      navTo(router, `/orders/${r.id}`);
    }
  }, "처리했어요.");

  if (s.poolId) return (
    <div className="space-y-5">
      <Card title="이용 기간">
        <p className="text-sm">만료 <b>{dt(s.expiresAt)}</b> ({left > 0 ? `${left}일 남음` : "만료됨"}) · 자동 결제 없음</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => navTo(router, `/servers?renew=${s.poolId}`)}>30일 연장</Button>
          <Button variant="ghost" onClick={() => navTo(router, `/order?mode=pool&upgrade=${s.poolId}`)}>더 큰 서버로 업그레이드</Button>
        </div>
        <p className="mt-3 text-xs text-muted">업그레이드하면 남은 기간만큼 차액만 내고, 파일은 그대로예요.</p>
      </Card>
    </div>
  );

  return (
    <div className="space-y-5">
      {s.plan.isFree && <OpenPromo category={s.category} />}
      <Card title="이용 기간">
        {s.status === "EXPIRED" && <p className="mb-3 rounded-lg bg-warn/10 p-3 text-sm text-warn">갱신하면 서버가 기존 데이터 그대로 복구되고 다시 켜져요. 보관 기한: {dt(s.deleteAt)}</p>}
        <p className="text-sm">만료 <b>{dt(s.expiresAt)}</b> ({left > 0 ? `${left}일 남음` : "만료됨"}) · 플랜 {s.plan.name} {s.plan.isFree ? "(무료)" : `(${krw(s.plan.priceKrw)}/30일)`}</p>
        {s.extra.expiresAt && (s.extra.memoryMb || s.extra.diskMb || s.extra.cpuPercent) ? <p className="mt-1 text-xs text-ok">추가 리소스 +{mb(s.extra.memoryMb)} RAM, +{mb(s.extra.diskMb)} 디스크, +{s.extra.cpuPercent}% CPU (만료 {dt(s.extra.expiresAt)})</p> : null}
        {s.plan.isFree ? (
          <Button className="mt-4" disabled={left > 2} loading={busy === "free"} onClick={() => run("free", async () => { await api(`/api/servers/${s.id}/renew-free`, { method: "POST" }); await reload(); }, s.status === "EXPIRED" ? "복구하고 7일 연장했어요." : "7일 연장했어요.")}>무료 갱신 (7일){left > 2 ? ` · ${left - 2}일 후 가능` : ""}</Button>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-4">
            <Field label="결제 방법"><Select value={method} onChange={(e) => setMethod(e.target.value)}><option value="BANK_TRANSFER">무통장 입금</option><option value="CRYPTO">가상화폐</option><option value="GROBLE">카드 결제</option><option value="POINTS">포인트</option></Select></Field>
            {method === "BANK_TRANSFER" && <Field label="입금자명"><Input value={depositor} onChange={(e) => setDepositor(e.target.value)} /></Field>}
            <Field label="쿠폰"><Input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} /></Field>
            <div className="flex items-end"><Button className="w-full" loading={busy === "RENEWAL"} disabled={method === "BANK_TRANSFER" && !depositor} onClick={() => order("RENEWAL", {})}>30일 갱신 {krw(s.plan.priceKrw)}</Button></div>
          </div>
        )}
      </Card>
      <p className="text-sm text-muted">더 큰 서버가 필요하면 <a href="/order?mode=pool" className="font-semibold text-accent underline-offset-4 hover:underline">유료 서버</a>를 받아 보세요.</p>
    </div>
  );
}
