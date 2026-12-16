"use client";
import { useState } from "react";
import QRCode from "qrcode";
import { api, dt } from "@/lib/api";
import { Fold } from "@/components/Fold";
import { ask, Button, Copy, cx, Input, Loading, Modal, Toggle, useAction, useApi } from "@/components/ui";

const post = <T,>(id: string, b: Record<string, unknown>) => api<T>(`/api/zones/${id}/apps`, { body: b });
const card = "rounded-3xl border border-line bg-white/[0.02]";
/** 처음 쓰기 전의 화면: 그림, 한 줄 설명, 버튼 */
const Start = ({ img, text, children }: { img: string; text: string; children: React.ReactNode }) => (
  <section className={cx(card, "px-6 py-12 text-center")}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={img} alt="" className="mx-auto h-44" /><p className="mb-6 mt-4 text-muted">{text}</p>{children}</section>
);

// ───── 짧은 주소 ─────
type Link = { id: string; slug: string; url: string; clicks: number; lastAt: string | null; days: number[] };
const Bars = ({ days }: { days: number[] }) => { const top = Math.max(...days, 1); return <span aria-hidden="true" className="hidden h-7 w-24 shrink-0 items-end gap-0.5 sm:flex">{days.map((n, i) => <span key={i} className={cx("flex-1 rounded-sm", n ? "bg-accent" : "bg-white/10")} style={{ height: `${Math.max(8, (n / top) * 100)}%` }} />)}</span>; };

export function Links({ id, name }: { id: string; name: string }) {
  const d = useApi<{ host: string | null; links: Link[] }>(`/api/zones/${id}/apps?s=links`), { busy, run } = useAction();
  const [sub, setSub] = useState("go"), [win, setWin] = useState<"host" | "link" | null>(null), [f, setF] = useState({ id: "", slug: "", url: "" }), [qr, setQr] = useState<{ to: string; img: string } | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  const { host, links } = d.data, full = (l: Link) => `${host}/${l.slug}`;
  const edit = (l?: Link) => { setF(l ? { id: l.id, slug: l.slug, url: l.url } : { id: "", slug: "", url: "" }); setWin("link"); };
  const save = () => void run("save", async () => { await post(id, { do: "link", id: f.id || undefined, slug: f.slug, url: f.url }); await d.reload(); setWin(null); }, f.id ? "고쳤어요." : "짧은 주소를 만들었어요.");
  const hostForm = (
    <Modal open={win === "host"} onClose={() => setWin(null)} title="짧은 주소 시작하기">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void run("host", async () => { await post(id, { do: "host", name: sub }); await d.reload(); setWin(null); }, "이제 짧은 주소를 만들 수 있어요."); }}>
        <label className="block text-sm"><span className="text-muted">앞에 붙일 이름</span><span className="mt-1.5 flex items-center gap-2"><Input value={sub} onChange={(e) => setSub(e.target.value)} maxLength={60} autoCapitalize="none" required /><span className="shrink-0 font-mono text-muted">.{name}</span></span></label>
        <Button className="w-full" loading={busy === "host"}>시작하기</Button>
      </form>
    </Modal>
  );
  if (!host && !links.length) return <><Start img="/img/domains/hero.webp" text={`긴 주소를 go.${name}/이름 으로 줄이고 클릭 수를 봐요.`}><Button onClick={() => setWin("host")}>시작하기</Button></Start>{hostForm}</>;
  return (
    <>
      <section className={cx(card, "p-6")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold">짧은 주소 <span className="font-normal text-muted">{links.length}</span></h2>{host && <p className="mt-0.5 font-mono text-sm text-muted">{host}</p>}</div>
          <div className="flex gap-2">{host ? <><Button variant="ghost" loading={busy === "close"} onClick={() => void (async () => { if (await ask.confirm(`${host} 을(를) 끌까요? 만든 짧은 주소가 모두 열리지 않아요.`)) await run("close", async () => { await post(id, { do: "unhost" }); await d.reload(); }, "껐어요. 목록은 남아 있어요."); })()}>끄기</Button><Button onClick={() => edit()}>만들기</Button></> : <Button onClick={() => setWin("host")}>다시 켜기</Button>}</div>
        </div>
        {!links.length ? <p className="py-12 text-center text-sm text-muted">아직 만든 주소가 없어요.</p> : (
          <ul className="mt-3 divide-y divide-line">{links.map((l) => (
            <li key={l.id} className={cx("flex flex-wrap items-center gap-x-5 gap-y-2 py-4", !host && "opacity-50")}>
              <div className="min-w-0 flex-1 basis-56"><div className="flex items-center gap-3"><b className="truncate">/{l.slug}</b>{host && <Copy text={`https://${full(l)}`} />}</div><div className="truncate text-sm text-muted" title={l.url}>{l.url}</div></div>
              <Bars days={l.days} />
              <div className="w-20 shrink-0 text-right" title={l.lastAt ? `마지막 클릭 ${dt(l.lastAt)}` : undefined}><b className="tabular-nums">{l.clicks.toLocaleString()}</b><span className="text-sm text-muted"> 클릭</span></div>
              <div className="flex shrink-0 gap-3 text-xs text-muted">
                {host && <button className="hover:text-white" onClick={() => void run("qr", async () => setQr({ to: full(l), img: await QRCode.toDataURL(`https://${encodeURI(full(l))}`, { width: 640, margin: 2 }) }))}>QR</button>}
                <button className="hover:text-white" onClick={() => edit(l)}>고치기</button>
                <button className="hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`/${l.slug} 주소를 지울까요?`)) await run(`x${l.id}`, async () => { await post(id, { do: "unlink", id: l.id }); await d.reload(); }, "지웠어요."); })()}>지우기</button>
              </div>
            </li>))}</ul>)}
      </section>
      {hostForm}
      <Modal open={win === "link"} onClose={() => setWin(null)} title={f.id ? "짧은 주소 고치기" : "짧은 주소 만들기"}>
        <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="block text-sm"><span className="text-muted">보낼 주소</span><Input className="mt-1.5" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://example.com/event" maxLength={2000} required inputMode="url" autoCapitalize="none" /></label>
          <label className="block text-sm"><span className="text-muted">짧은 이름 (비우면 알아서 만들어요)</span><span className="mt-1.5 flex items-center gap-2"><span className="shrink-0 font-mono text-muted">{host ?? ""}/</span><Input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} placeholder="event" maxLength={60} autoCapitalize="none" /></span></label>
          <Button className="w-full" loading={busy === "save"}>{f.id ? "저장" : "만들기"}</Button>
        </form>
      </Modal>
      <Modal open={!!qr} onClose={() => setQr(null)} title="QR 코드">{qr && <div className="text-center">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={qr.img} alt={`${qr.to} QR 코드`} className="mx-auto w-64 rounded-2xl" /><p className="mt-4 break-all font-mono text-sm text-muted">{qr.to}</p><a href={qr.img} download={`${qr.to.replace(/[/.]/g, "-")}.png`} className="mt-5 inline-block rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a] transition hover:bg-white/90">내려받기</a></div>}</Modal>
    </>
  );
}

// ───── 문의 폼 ─────
type Form = { id: string; name: string; notify: boolean; action: string; total: number; fresh: number };
type Entry = { id: string; data: Record<string, string>; fresh: boolean; createdAt: string };
const codeOf = (f: Form) => `<form action="${f.action}" method="post">
  <input name="이름" placeholder="이름" required>
  <input name="이메일" type="email" placeholder="이메일" required>
  <textarea name="내용" placeholder="내용" required></textarea>
  <input name="_gotcha" style="display:none" tabindex="-1" autocomplete="off">
  <button>보내기</button>
</form>`;
function Entries({ id, form, reload }: { id: string; form: Form; reload: () => Promise<unknown> }) {
  const d = useApi<{ entries: Entry[] }>(`/api/zones/${id}/apps?s=entries&form=${form.id}`), { run } = useAction(); if (!d.data) return <Loading error={d.error} />;
  if (!d.data.entries.length) return <p className="py-10 text-center text-sm text-muted">아직 받은 문의가 없어요.</p>;
  return <ul className="divide-y divide-line">{d.data.entries.map((e) => (
    <li key={e.id} className="py-4 first:pt-0">
      <div className="flex items-center gap-3 text-xs text-muted">{e.fresh && <span className="rounded-full bg-accent/25 px-2 py-0.5 font-semibold text-white">새 문의</span>}<span className="flex-1">{dt(e.createdAt)}</span><button className="hover:text-bad" onClick={() => void (async () => { if (await ask.confirm("이 문의를 지울까요?")) await run(e.id, async () => { await post(id, { do: "unentry", id: form.id, entry: e.id }); await d.reload(); await reload(); }, "지웠어요."); })()}>지우기</button></div>
      <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[96px_1fr]">{Object.entries(e.data).map(([k, v]) => <div key={k} className="contents"><dt className="truncate text-muted" title={k}>{k}</dt><dd className="whitespace-pre-wrap break-words">{v}</dd></div>)}</dl>
    </li>))}</ul>;
}
export function Forms({ id, name }: { id: string; name: string }) {
  const d = useApi<{ forms: Form[] }>(`/api/zones/${id}/apps?s=forms`), { busy, run } = useAction(), [win, setWin] = useState<"new" | "code" | "entries" | null>(null), [pick, setPick] = useState<string | null>(null), [title, setTitle] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  const { forms } = d.data, cur = forms.find((f) => f.id === pick), close = () => { if (win === "entries") void d.reload(); setWin(null); };
  const make = (
    <Modal open={win === "new"} onClose={close} title="문의 폼 만들기">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void run("new", async () => { const r = await post<{ id: string }>(id, { do: "form", name: title }); await d.reload(); setTitle(""); setPick(r.id); setWin("code"); }, "폼을 만들었어요."); }}>
        <label className="block text-sm"><span className="text-muted">이름</span><Input className="mt-1.5" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="견적 문의" maxLength={60} required /></label>
        <Button className="w-full" loading={busy === "new"}>만들기</Button>
      </form>
    </Modal>
  );
  return (
    <>
      {!forms.length ? <Start img="/img/domains/mail.webp" text="서버를 만들지 않아도 내 사이트에서 문의를 받아요."><Button onClick={() => setWin("new")}>문의 폼 만들기</Button></Start> : (
        <section className={cx(card, "p-6")}>
          <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">문의 폼 <span className="font-normal text-muted">{forms.length}</span></h2><Button onClick={() => setWin("new")}>만들기</Button></div>
          <ul className="mt-3 divide-y divide-line">{forms.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4">
              <div className="min-w-0 flex-1 basis-40"><b>{f.name}</b><div className="text-sm text-muted">받은 문의 {f.total}개{f.fresh > 0 && <span className="text-[#c4b5fd]"> · 새 문의 {f.fresh}개</span>}</div></div>
              <Toggle checked={f.notify} onChange={(on) => void run(`n${f.id}`, async () => { await post(id, { do: "notify", id: f.id, on }); await d.reload(); }, on ? "새 문의를 메일로 알려 드려요." : "메일 알림을 껐어요.")} label="메일 알림" />
              <div className="flex gap-2"><Button variant="ghost" onClick={() => { setPick(f.id); setWin("code"); }}>넣는 방법</Button><Button variant="ghost" onClick={() => { setPick(f.id); setWin("entries"); }}>문의 보기</Button></div>
              <button className="text-xs text-muted hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`'${f.name}' 폼을 지울까요? 받은 문의 ${f.total}개도 함께 지워져요.`)) await run(`x${f.id}`, async () => { await post(id, { do: "unform", id: f.id }); await d.reload(); }, "지웠어요."); })()}>지우기</button>
            </li>))}</ul>
        </section>)}
      {make}
      <Modal open={win === "code" && !!cur} onClose={close} title="사이트에 넣기">{cur && <div className="space-y-4 text-sm"><p className="text-muted">아래 코드를 {name} 페이지에 붙여 넣으세요. 칸은 마음대로 바꿔도 돼요.</p><div className="rounded-2xl border border-line bg-black/40 p-4"><div className="mb-2 text-right"><Copy text={codeOf(cur)} /></div><pre className="overflow-x-auto font-mono text-xs leading-relaxed">{codeOf(cur)}</pre></div><p className="text-muted">보낸 뒤에 열 페이지를 정하려면 이름이 <code>_next</code> 인 숨은 칸에 주소를 넣으세요.</p></div>}</Modal>
      <Modal open={win === "entries" && !!cur} onClose={close} title={cur?.name ?? ""}>{cur && <Entries id={id} form={cur} reload={d.reload} />}</Modal>
    </>
  );
}

// ───── 사이트 검사 ─────
type Result = { url: string; score: number; checks: { group: string; ok: boolean; title: string; detail?: string; fix: string; tab?: string }[] };
export function Inspect({ id, name }: { id: string; name: string }) {
  const { busy, run } = useAction(), [r, setR] = useState<Result | null>(null), go = () => void run("go", async () => setR(await post<Result>(id, { do: "inspect" })));
  if (!r) return <Start img="/img/domains/verify.webp" text={`${name} 의 보안, 속도, 검색 설정을 한 번에 확인해요.`}><Button loading={busy === "go"} onClick={go}>검사하기</Button></Start>;
  const bad = r.checks.filter((c) => !c.ok), good = r.checks.filter((c) => c.ok);
  return (
    <>
      <section className={cx(card, "flex flex-wrap items-center gap-6 p-6")}>
        <div className={cx("text-5xl font-extrabold tabular-nums", r.score >= 85 ? "text-ok" : r.score >= 60 ? "text-warn" : "text-bad")}>{r.score}<span className="text-lg font-semibold text-muted">점</span></div>
        <div className="min-w-0 flex-1"><b>{bad.length ? `고치면 좋은 것이 ${bad.length}개 있어요` : "모두 좋아요"}</b><p className="truncate text-sm text-muted">{r.url}</p></div>
        <Button variant="ghost" loading={busy === "go"} onClick={go}>다시 검사</Button>
      </section>
      {bad.length > 0 && <section className={cx(card, "divide-y divide-line")}>{bad.map((c) => <div key={c.title} className="flex flex-wrap items-center gap-4 px-6 py-4"><div className="min-w-0 flex-1 basis-60"><span className="text-xs text-muted">{c.group}{c.detail && ` · ${c.detail}`}</span><p className="mt-0.5">{c.fix}</p></div>{c.tab && <a href={`/domains/${id}?tab=${c.tab}`} className="shrink-0 rounded-full border border-line px-4 py-2 text-sm font-semibold transition hover:border-white/40">고치러 가기</a>}</div>)}</section>}
      {good.length > 0 && <details className={cx(card, "px-6 py-4")}><summary className="cursor-pointer font-semibold">통과한 것 {good.length}개</summary><ul className="mt-3 space-y-2 text-sm">{good.map((c) => <li key={c.title} className="flex gap-3"><span className="text-ok">✓</span><span className="flex-1">{c.title}</span><span className="max-w-[50%] truncate text-muted">{c.detail}</span></li>)}</ul></details>}
    </>
  );
}

// ───── 점검 화면 (규칙 탭의 한 줄) ─────
export function Maintenance({ id, now, reload }: { id: string; now?: { title: string; text: string; allowIps: string[] }; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction(), [f, setF] = useState({ title: now?.title ?? "잠시 점검하고 있어요", text: now?.text ?? "", ips: (now?.allowIps ?? []).join("\n") });
  const send = (on: boolean) => void run(on ? "on" : "off", async () => { await post(id, { do: "maintenance", on, title: f.title, text: f.text, allowIps: f.ips.split(/[\s,]+/).filter(Boolean) }); await reload(); }, on ? "방문자에게 점검 화면을 보여 줘요." : "점검 화면을 껐어요.");
  return (
    <Fold title="점검 화면" sub="사이트를 고치는 동안 안내 화면을 보여 줘요." value={now ? <b className="text-warn">켜짐</b> : "꺼짐"}>
      <div className="space-y-5 text-sm">
        <label className="block"><span className="text-muted">제목</span><Input className="mt-1.5" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={60} /></label>
        <label className="block"><span className="text-muted">안내</span><textarea rows={3} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={500} placeholder="오후 3시에 다시 열어요." className="mt-1.5 w-full rounded-xl border border-line bg-white/[0.03] px-4 py-3 outline-none focus:border-accent" /></label>
        <label className="block"><span className="text-muted">사이트를 그대로 볼 IP (한 줄에 하나)</span><textarea rows={2} value={f.ips} onChange={(e) => setF({ ...f, ips: e.target.value })} placeholder="203.0.113.10" className="mt-1.5 w-full rounded-xl border border-line bg-white/[0.03] px-4 py-3 font-mono outline-none focus:border-accent" /></label>
        <div className="flex gap-2"><Button className="flex-1" loading={busy === "on"} onClick={() => send(true)}>{now ? "고친 내용 적용" : "켜기"}</Button>{now && <Button variant="ghost" loading={busy === "off"} onClick={() => send(false)}>끄기</Button>}</div>
      </div>
    </Fold>
  );
}
