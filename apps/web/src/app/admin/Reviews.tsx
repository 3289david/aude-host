"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Select, Loading, useApi, useAction, Badge, Empty } from "@/components/ui";

type Row = {
  id: string; name: string; email: string; rating: number; body: string; label: string | null; story: string | null;
  approved: boolean; hidden: boolean; featured: boolean; updatedAt: string; uses: string[]; since: string | null;
};

/** 관리자: 손님이 쓴 후기를 확인하고 공개 · 숨기기 · 고객 사례로 올리기 */
export function Reviews() {
  const [filter, setFilter] = useState("pending");
  const d = useApi<Row[]>(`/api/admin/reviews?filter=${filter}`, [filter]);
  const { busy, run } = useAction();
  const set = (x: Row, patch: Record<string, boolean>, msg: string) =>
    run(x.id, async () => { await api(`/api/admin/reviews/${x.id}`, { method: "PATCH", body: patch }); await d.reload(); }, msg);
  return (
    <Card title="후기 · 고객 사례" actions={<Select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="pending">확인 대기</option><option value="public">공개 중</option><option value="hidden">숨김</option></Select>}>
      <p className="mb-4 text-sm text-muted">서버를 실제로 만든 회원만 쓸 수 있어요. 공개하면 /reviews 에 보이고, 고객 사례로 올리면 홈과 후기 페이지 위쪽에 크게 보여요. 손님이 고치면 다시 확인 대기로 와요.</p>
      {!d.data ? <Loading error={d.error} /> : d.data.length === 0 ? <Empty>{filter === "pending" ? "확인할 후기가 없어요." : "없어요."}</Empty> : (
        <div className="space-y-3">
          {d.data.map((x) => (
            <div key={x.id} className="rounded-2xl border border-line bg-white/[0.02] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[#ffd166]">{"★".repeat(x.rating)}<span className="text-white/20">{"★".repeat(5 - x.rating)}</span></span>
                <b>{x.name}</b><span className="text-xs text-muted">{x.email}</span>
                {x.featured && <Badge tone="brand">고객 사례</Badge>}
                {x.hidden ? <Badge tone="bad">숨김</Badge> : x.approved ? <Badge tone="ok">공개</Badge> : <Badge tone="warn">확인 대기</Badge>}
                <span className="ml-auto text-xs text-muted">{dt(x.updatedAt)}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-[15px]">{x.body}</p>
              {x.story && <p className="mt-2 whitespace-pre-wrap rounded-xl bg-white/[0.03] p-3 text-sm text-white/80">{x.story}</p>}
              <div className="mt-2 text-xs text-muted">
                {x.label && <>스스로 쓴 설명: {x.label} · </>}실제 서버: {x.uses.join(", ") || "없음"}{x.since && <> · {dt(x.since)}부터</>}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-sm">
                {!x.approved || x.hidden ? <Button size="sm" loading={busy === x.id} onClick={() => void set(x, { approved: true }, "공개했어요.")}>공개</Button> : null}
                {x.featured
                  ? <button disabled={busy === x.id} onClick={() => void set(x, { featured: false }, "고객 사례에서 내렸어요.")} className="text-muted hover:text-white">사례에서 내리기</button>
                  : <button disabled={busy === x.id || !x.story} title={x.story ? "" : "긴 이야기를 쓴 후기만 사례로 올릴 수 있어요"} onClick={() => void set(x, { featured: true }, "고객 사례로 올렸어요.")} className="text-accent hover:text-white disabled:opacity-40">고객 사례로 올리기</button>}
                {!x.hidden && <button disabled={busy === x.id} onClick={() => void set(x, { hidden: true }, "숨겼어요.")} className="text-bad">숨기기</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

type Promo = { liveStats: boolean; stats: { running: number; created: number; users: number }; referral: { percent: number; days: number; monthlyCap: number } };

/** 관리자: 홈 실시간 숫자 · 친구 초대 쿠폰 설정 */
export function PromoSettings() {
  const d = useApi<Promo>("/api/admin/promo");
  const { busy, run } = useAction();
  const [ref, setRef] = useState<Promo["referral"] | null>(null);
  const r = ref ?? d.data?.referral;
  if (!d.data || !r) return <Card title="홍보 설정"><Loading error={d.error} /></Card>;
  const save = (body: Record<string, unknown>, msg: string) => run("promo", async () => { await api("/api/admin/promo", { method: "PUT", body }); setRef(null); await d.reload(); }, msg);
  const num = (k: keyof Promo["referral"], label: string, suffix: string) => (
    <label className="flex items-center gap-2 text-sm"><span className="text-muted">{label}</span>
      <input type="number" value={r[k]} onChange={(e) => setRef({ ...r, [k]: Number(e.target.value) })} className="w-20 rounded-xl border border-line bg-white/[0.03] px-3 py-1.5 outline-none focus:border-accent" />{suffix}</label>
  );
  return (
    <Card title="홍보 설정">
      <div className="space-y-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <b className="flex-1">홈에 실제 숫자 보여 주기</b>
            <Button size="sm" variant={d.data.liveStats ? "subtle" : "primary"} loading={busy === "promo"} onClick={() => void save({ liveStats: !d.data!.liveStats }, d.data!.liveStats ? "숫자를 숨겼어요." : "홈에 숫자를 보여 줘요.")}>{d.data.liveStats ? "숨기기" : "보여 주기"}</Button>
          </div>
          <p className="mt-1 text-sm text-muted">지금 돌아가는 서버 {d.data.stats.running} · 지금까지 만든 서버 {d.data.stats.created} · 가입한 사람 {d.data.stats.users}. 숫자가 작을 땐 꺼 두는 게 나아요.</p>
        </div>
        <div className="border-t border-line pt-4">
          <b>친구 초대 쿠폰</b>
          <p className="mt-1 text-sm text-muted">초대받은 친구가 휴대폰 인증 후 첫 서버를 만들면 둘 다 받는 개인 할인 쿠폰이에요. 포인트는 결제로만 늘어나서 쿠폰으로 줘요.</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {num("percent", "할인", "%")}{num("days", "쓸 수 있는 기간", "일")}{num("monthlyCap", "한 사람 한 달 최대", "장")}
            <Button size="sm" loading={busy === "promo"} disabled={!ref} onClick={() => void save({ referral: r }, "저장했어요.")}>저장</Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

type LinkRow = { id: string; slug: string; target: string; clicks: number; disabled: boolean; email: string; createdAt: string };

/** 관리자: 손님이 만든 짧은 링크 (피싱 · 신고되면 막기) */
export function ShortLinksAdmin() {
  const d = useApi<LinkRow[]>("/api/admin/links");
  const { busy, run } = useAction();
  return (
    <Card title="짧은 링크 (최근 200개)">
      {!d.data ? <Loading error={d.error} /> : d.data.length === 0 ? <Empty>아직 없어요.</Empty> : (
        <div className="divide-y divide-line text-sm">
          {d.data.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <b className="font-mono">/s/{l.slug}</b>
              <span className="min-w-0 flex-1 truncate text-muted" title={l.target}>→ {l.target}</span>
              <span className="text-xs text-muted">{l.email} · 클릭 {l.clicks} · {dt(l.createdAt)}</span>
              <button disabled={busy === l.id} onClick={() => void run(l.id, async () => { await api(`/api/admin/links/${l.id}`, { method: "PATCH", body: { disabled: !l.disabled } }); await d.reload(); }, l.disabled ? "풀었어요." : "막았어요.")} className={l.disabled ? "text-accent" : "text-bad"}>{l.disabled ? "풀기" : "막기"}</button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
