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
