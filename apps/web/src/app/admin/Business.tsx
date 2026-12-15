"use client";
import { api, dt } from "@/lib/api";
import { Button, Loading, Badge, useApi, useAction, ask } from "@/components/ui";

type D = { inquiries: { id: string; company: string; name: string; email: string; phone: string | null; message: string; handledAt: string | null; createdAt: string }[]; workspaces: { id: string; name: string; plan: string; owner: string; members: number; apps: number; createdAt: string }[]; login: { methods: { method: string | null; n: number }[]; total: number; week: number; today: number } };
/** 관리자: 기업 문의 · 워크스페이스 요금제 · 로그인 통계 */
export function Business() {
  const d = useApi<D>("/api/admin/business");
  const { run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  const { inquiries, workspaces, login } = d.data;
  const patch = (body: Record<string, string>, msg: string) => run("biz", async () => { await api("/api/admin/business", { method: "PATCH", body }); await d.reload(); }, msg);
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-3 gap-3">{[["전체 회원", login.total], ["새 회원 (7일)", login.week], ["오늘 쓴 사람", login.today]].map(([l, n]) => <div key={l} className="rounded-2xl border border-line p-4"><div className="text-xs text-muted">{l}</div><div className="text-2xl font-extrabold">{n.toLocaleString()}</div></div>)}</div>
      <section><h3 className="font-bold">로그인 방법 (7일)</h3><div className="mt-2 flex flex-wrap gap-2 text-sm">{login.methods.map((m) => <span key={m.method ?? "-"} className="rounded-full border border-line px-3 py-1">{m.method ?? "예전 기록"} <b>{m.n}</b></span>)}</div></section>
      <section><h3 className="font-bold">도입 문의 {inquiries.filter((x) => !x.handledAt).length}건 대기</h3>
        <ul className="mt-2 divide-y divide-line">{inquiries.map((q) => <li key={q.id} className="py-3 text-sm"><div className="flex flex-wrap items-center gap-2"><b>{q.company}</b><span>{q.name}</span><a href={`mailto:${q.email}`} className="text-accent">{q.email}</a><span className="text-muted">{q.phone}</span><span className="ml-auto text-xs text-muted">{dt(q.createdAt)}</span>{q.handledAt ? <Badge tone="ok">답함</Badge> : <Button size="sm" variant="ghost" onClick={() => void patch({ inquiryId: q.id }, "답한 것으로 표시했어요.")}>답함으로 표시</Button>}</div><p className="mt-1 whitespace-pre-line text-muted">{q.message}</p></li>)}{!inquiries.length && <li className="py-2 text-sm text-muted">아직 없어요.</li>}</ul></section>
      <section><h3 className="font-bold">워크스페이스 {workspaces.length}개</h3>
        <ul className="mt-2 divide-y divide-line">{workspaces.map((w) => { const biz = w.plan === "ENTERPRISE"; return <li key={w.id} className="flex flex-wrap items-center gap-3 py-2 text-sm"><b>{w.name}</b><span className="text-muted">{w.owner} · 멤버 {w.members}명 · 서비스 {w.apps}개</span><span className="ml-auto"><Badge tone={biz ? "brand" : "muted"}>{biz ? "기업" : "팀"}</Badge></span><Button size="sm" variant="ghost" onClick={() => void (async () => { if (await ask.confirm(`"${w.name}" 워크스페이스를 ${biz ? "팀" : "기업"} 요금제로 바꿀까요?${biz ? " SSO 와 Identity 로그인이 바로 멈춰요." : ""}`)) await patch({ workspaceId: w.id, plan: biz ? "TEAM" : "ENTERPRISE" }, "요금제를 바꿨어요."); })()}>{biz ? "팀으로" : "기업으로"}</Button></li>; })}</ul></section>
    </div>
  );
}
