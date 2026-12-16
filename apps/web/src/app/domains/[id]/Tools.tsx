"use client";
import { useEffect, useState } from "react";
import { api, dt } from "@/lib/api";
import { Fold } from "@/components/Fold";
import { ask, Badge, Button, cx, Input, Loading, Modal, Select, toast, Toggle, useAction, useApi } from "@/components/ui";

const post = <T,>(id: string, b: Record<string, unknown>) => api<T>(`/api/zones/${id}/tools`, { body: b });
/** 창을 열면 바로 한 번 실행하고, 다시 누르면 새로 한다 */
function useRun<T>(id: string, b: Record<string, unknown>) {
  const [r, setR] = useState<T | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); setErr(""); try { setR(await post<T>(id, b)); } catch (e) { setErr(e instanceof Error ? e.message : "확인하지 못했어요."); } finally { setBusy(false); } };
  useEffect(() => { void go(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { r, err, busy, go };
}
const Wait = ({ text }: { text: string }) => <div className="py-12 text-center" role="status"><span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-accent" /><p className="mt-4 text-sm text-muted">{text}</p></div>;
const Fail = ({ text, go }: { text: string; go: () => void }) => <div className="py-8 text-center"><p className="text-sm">{text}</p><Button className="mt-5" variant="ghost" onClick={go}>다시 하기</Button></div>;

type Check = { group: string; ok: boolean; title: string; detail?: string; fix: string; tab?: string };
function Result({ id, checks, head }: { id: string; checks: Check[]; head: React.ReactNode }) {
  const bad = checks.filter((c) => !c.ok), good = checks.filter((c) => c.ok);
  return (
    <div className="space-y-5">{head}
      {bad.length > 0 && <ul className="divide-y divide-line rounded-2xl border border-line">{bad.map((c) => <li key={c.title} className="flex flex-wrap items-center gap-3 px-4 py-3.5 text-sm"><div className="min-w-0 flex-1 basis-56"><span className="text-xs text-muted">{c.group}{c.detail && ` · ${c.detail}`}</span><p className="mt-0.5">{c.fix}</p></div>{c.tab && <a href={`/domains/${id}?tab=${c.tab}`} className="shrink-0 rounded-full border border-line px-4 py-2 text-xs font-semibold transition hover:border-white/40">고치러 가기</a>}</li>)}</ul>}
      {good.length > 0 && <ul className="space-y-2 text-sm">{good.map((c) => <li key={c.title} className="flex gap-3"><span className="text-ok">✓</span><span className="flex-1">{c.title}</span><span className="max-w-[50%] truncate text-muted">{c.detail}</span></li>)}</ul>}
    </div>
  );
}
function Site({ id }: { id: string }) {
  const { r, err, busy, go } = useRun<{ url: string; score: number; checks: Check[] }>(id, { do: "inspect" });
  if (err) return <Fail text={err} go={() => void go()} />; if (!r || busy) return <Wait text="사이트를 열어 보고 있어요." />;
  const n = r.checks.filter((c) => !c.ok).length;
  return <Result id={id} checks={r.checks} head={<div className="flex items-center gap-5"><div className={cx("text-5xl font-extrabold tabular-nums", r.score >= 85 ? "text-ok" : r.score >= 60 ? "text-warn" : "text-bad")}>{r.score}<span className="text-lg font-semibold text-muted">점</span></div><div className="min-w-0"><b>{n ? `고치면 좋은 것이 ${n}개 있어요` : "모두 좋아요"}</b><p className="truncate text-sm text-muted">{r.url}</p></div></div>} />;
}
function MailCheck({ id }: { id: string }) {
  const { r, err, busy, go } = useRun<{ checks: Check[] }>(id, { do: "mail" });
  if (err) return <Fail text={err} go={() => void go()} />; if (!r || busy) return <Wait text="메일 설정을 읽고 있어요." />;
  const n = r.checks.filter((c) => !c.ok).length; return <Result id={id} checks={r.checks} head={<b>{n ? `고치면 좋은 것이 ${n}개 있어요` : "메일 설정이 모두 좋아요"}</b>} />;
}
function Spread({ id, name }: { id: string; name: string }) {
  const [f, setF] = useState({ name: "", type: "A" }), [r, setR] = useState<{ name: string; type: string; same: boolean; rows: { label: string; values: string[] | null }[] } | null>(null), { busy, run } = useAction();
  return (
    <div className="space-y-5">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void run("go", async () => setR(await post(id, { do: "spread", ...f }))); }}>
        <Select aria-label="종류" className="!w-28" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{["A", "AAAA", "CNAME", "MX", "TXT", "NS"].map((x) => <option key={x}>{x}</option>)}</Select>
        <Input aria-label="이름" className="!w-40" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="www (비우면 그대로)" maxLength={200} autoCapitalize="none" /><span className="min-w-0 flex-1 truncate text-sm text-muted">.{name}</span>
        <Button loading={busy === "go"}>확인</Button>
      </form>
      {r && <><p className="text-sm font-semibold">{r.rows.every((x) => !x.values?.length) ? "어디에서도 값을 찾지 못했어요." : r.same ? "모든 곳에서 같은 값을 줘요." : "아직 퍼지는 중이에요. 곳마다 값이 달라요."}</p>
        <ul className="divide-y divide-line rounded-2xl border border-line text-sm">{r.rows.map((x) => <li key={x.label} className="flex gap-4 px-4 py-3"><span className="w-28 shrink-0 font-semibold">{x.label}</span><span className={cx("min-w-0 flex-1 break-all font-mono", !x.values?.length && "text-muted")}>{x.values === null ? "답이 없어요" : x.values.length ? x.values.join(", ") : "값이 없어요"}</span></li>)}</ul></>}
    </div>
  );
}
function Alike({ id }: { id: string }) {
  const { r, err, busy, go } = useRun<{ taken: { domain: string; site: boolean; mail: boolean }[]; free: string[]; failed: number }>(id, { do: "alike" });
  if (err) return <Fail text={err} go={() => void go()} />; if (!r || busy) return <Wait text="비슷한 이름을 찾고 있어요. 10초쯤 걸려요." />;
  return (
    <div className="space-y-6">
      <section><b>{r.taken.length ? `다른 사람이 쓰는 비슷한 이름이 ${r.taken.length}개 있어요` : "비슷한 이름을 쓰는 사람이 없어요"}</b>
        {r.taken.length > 0 && <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto rounded-2xl border border-line text-sm">{r.taken.map((x) => <li key={x.domain} className="flex items-center gap-2 px-4 py-3"><span className="min-w-0 flex-1 truncate font-semibold">{x.domain}</span>{x.site && <Badge tone="warn">사이트 있음</Badge>}{x.mail && <Badge tone="muted">메일 사용</Badge>}</li>)}</ul>}
        {r.failed > 0 && <p className="mt-2 text-xs text-muted">{r.failed}개는 답을 받지 못했어요.</p>}
      </section>
      {r.free.length > 0 && <section><b>아직 아무도 쓰지 않아요</b><div className="mt-3 flex flex-wrap gap-2">{r.free.map((x) => <a key={x} href={`/domains/new?q=${encodeURIComponent(x)}`} className="rounded-full border border-line px-4 py-2 text-sm transition hover:border-accent">{x}</a>)}</div></section>}
    </div>
  );
}
/** 점검 탭: 한 줄에 하나, 누르면 창에서 결과를 보여 준다 */
export function Tools({ id, name, watching, reload }: { id: string; name: string; watching: boolean; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  return (
    <>
      <Fold title="사이트 검사" sub="보안, 속도, 검색 설정을 점수로 봐요." button="검사하기"><Site id={id} /></Fold>
      <Fold title="메일 점검" sub="보낸 메일이 스팸함에 가지 않게 확인해요." button="점검하기"><MailCheck id={id} /></Fold>
      <Fold title="DNS 전파 확인" sub="바꾼 주소가 통신사마다 반영됐는지 봐요." button="확인하기"><Spread id={id} name={name} /></Fold>
      <Fold title="비슷한 도메인 찾기" sub="내 이름을 흉내 낸 도메인이 있는지 봐요." button="찾기"><Alike id={id} /></Fold>
      <Fold title="이상하면 알려 주기" sub="네임서버가 바뀌거나, 인증서가 끝나 가거나, 비슷한 도메인이 생기면 메일로 알려 드려요." actions={<Toggle checked={watching} disabled={busy === "w"} onChange={(on) => void run("w", async () => { await post(id, { do: "watch", on }); await reload(); }, on ? "이상하면 메일로 알려 드려요." : "알림을 껐어요.")} label="" />} />
    </>
  );
}

// ───── DNS 백업 (DNS 탭의 버튼) ─────
type Rec = { type: string; name: string; content: string };
const Lines = ({ title, list, tone }: { title: string; list: Rec[]; tone: string }) => list.length ? <section><b className={tone}>{title} {list.length}개</b><ul className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-2xl bg-black/30 p-3 font-mono text-xs">{list.map((r, i) => <li key={i} className="flex gap-3"><span className="w-12 shrink-0 text-muted">{r.type}</span><span className="min-w-0 flex-1 truncate">{r.name}</span><span className="min-w-0 flex-1 truncate text-muted" title={r.content}>{r.content}</span></li>)}</ul></section> : null;
function Backups({ id, done }: { id: string; done: () => Promise<unknown> }) {
  const d = useApi<{ list: { id: string; count: number; createdAt: string }[] }>(`/api/zones/${id}/tools`), [pick, setPick] = useState<{ id: string; at: string; add: Rec[]; remove: Rec[] } | null>(null), { busy, run } = useAction();
  if (!d.data) return <Loading error={d.error} />;
  if (pick) return (
    <div className="space-y-5"><p className="text-sm text-muted">{dt(pick.at)}의 DNS로 되돌려요.</p>
      {!pick.add.length && !pick.remove.length ? <p className="py-6 text-center">지금과 똑같아요.</p> : <><Lines title="다시 넣는 레코드" list={pick.add} tone="text-ok" /><Lines title="지우는 레코드" list={pick.remove} tone="text-bad" /></>}
      <div className="flex gap-2"><Button variant="ghost" onClick={() => setPick(null)}>목록으로</Button>{(pick.add.length > 0 || pick.remove.length > 0) && <Button className="flex-1" loading={busy === "r"} onClick={() => void (async () => { if (await ask.confirm("이때로 되돌릴까요? 지금 모습도 백업에 남아요.")) await run("r", async () => { const r = await post<{ added: number; removed: number }>(id, { do: "restore", snap: pick.id }); toast.ok(`되돌렸어요. ${r.added}개를 넣고 ${r.removed}개를 지웠어요.`); await done(); }); })()}>되돌리기</Button>}</div>
    </div>
  );
  return (
    <div><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted">바꾸기 전과 하루에 한 번, 최근 30개까지 남아요.</p><Button variant="ghost" loading={busy === "b"} onClick={() => void run("b", async () => { await post(id, { do: "backup" }); await d.reload(); }, "지금 모습을 남겼어요.")}>지금 백업</Button></div>
      {!d.data.list.length ? <p className="py-10 text-center text-sm text-muted">아직 백업이 없어요.</p> : <ul className="mt-3 divide-y divide-line">{d.data.list.map((x) => <li key={x.id} className="flex items-center gap-4 py-3 text-sm"><span className="flex-1">{dt(x.createdAt)}</span><span className="text-muted">레코드 {x.count}개</span><Button variant="ghost" loading={busy === x.id} onClick={() => void run(x.id, async () => setPick({ id: x.id, at: x.createdAt, ...(await api<{ add: Rec[]; remove: Rec[] }>(`/api/zones/${id}/tools?snap=${x.id}`)) }))}>비교</Button></li>)}</ul>}
    </div>
  );
}
export function DnsBackup({ id, reload }: { id: string; reload: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  return <><Button variant="ghost" onClick={() => setOpen(true)}>백업</Button><Modal open={open} onClose={() => setOpen(false)} title="DNS 백업"><Backups id={id} done={async () => { setOpen(false); await reload(); }} /></Modal></>;
}
