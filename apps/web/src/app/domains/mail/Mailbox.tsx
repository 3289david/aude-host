"use client";
import { useEffect, useRef, useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Input, Field, Select, Modal, Loading, useApi, useAction, ask, toast, cx } from "@/components/ui";

type Box = { id: string; zoneId: string; local: string; address: string; name: string; signature: string; autoReply: string | null; unread: number };
type Row = { id: string; folder: string; fromAddr: string; fromName: string | null; toAddr: string; subject: string; preview: string; read: boolean; star: boolean; files: number; createdAt: string };
type Msg = { id: string; folder: string; fromAddr: string; fromName: string | null; toAddr: string; cc: string | null; replyTo: string | null; subject: string; text: string; html: string | null; star: boolean; createdAt: string; files: { i: number; name: string; size: number }[] };
const FOLDERS = [["inbox", "받은 메일"], ["star", "별표"], ["sent", "보낸 메일"], ["spam", "스팸"], ["trash", "휴지통"]] as const;
type Draft = { to: string; cc: string; subject: string; text: string; replyId?: string };
const EMPTY: Draft = { to: "", cc: "", subject: "", text: "" };
const act = (b: Record<string, unknown>) => api("/api/mailbox", { body: b });
const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
const when = (s: string) => { const d = new Date(s), same = d.toDateString() === new Date().toDateString(); return d.toLocaleString("ko-KR", same ? { hour: "2-digit", minute: "2-digit" } : { month: "long", day: "numeric" }); };

export function Mailbox() {
  const b = useApi<{ zones: { id: string; name: string }[]; boxes: Box[] }>("/api/mailbox"), { busy, run } = useAction();
  const [boxId, setBoxId] = useState(""), [folder, setFolder] = useState<string>("inbox"), [q, setQ] = useState(""), [open, setOpen] = useState<string | null>(null), [pick, setPick] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null), [mk, setMk] = useState(false), [set, setSet] = useState(false);
  const box = b.data?.boxes.find((x) => x.id === boxId) ?? b.data?.boxes[0];
  const list = useApi<{ messages: Row[]; more: boolean }>(box ? `/api/mailbox?box=${box.id}&folder=${folder}&q=${encodeURIComponent(q)}` : null);
  const again = async () => { await Promise.all([list.reload(), b.reload()]); };
  // 새 메일을 30초마다 확인한다 (보고 있을 때만)
  const fresh = useRef(again); fresh.current = again;
  useEffect(() => { const i = setInterval(() => { if (!document.hidden) void fresh.current(); }, 30_000); return () => clearInterval(i); }, []);
  useEffect(() => { setPick([]); setOpen(null); }, [box?.id, folder]);
  if (!b.data) return <Loading error={b.error} />;
  if (!box) return (
    <div className="mx-auto max-w-xl py-16 text-center"><h1 className="text-3xl font-extrabold tracking-tight">메일</h1><p className="mt-2 text-muted">{b.data.zones.length ? "내 도메인 주소로 메일을 받고 보내요." : "먼저 도메인을 연결해 주세요."}</p>
      {b.data.zones.length ? <Button className="mt-6" onClick={() => setMk(true)}>메일함 만들기</Button> : <a href="/domains" className="mt-6 inline-block rounded-full bg-white px-6 py-3 font-bold text-[#05060a]">도메인으로 가기</a>}
      <New open={mk} zones={b.data.zones} onClose={() => setMk(false)} done={(id) => { setMk(false); setBoxId(id); void b.reload(); }} /></div>
  );
  const change = (ids: string[], p: Record<string, unknown>, ok?: string) => run("ch", async () => { await act({ do: "change", box: box.id, ids, ...p }); setPick([]); if (p.folder || p.erase) setOpen(null); await again(); }, ok);
  const rows = list.data?.messages ?? [];
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Select aria-label="메일함" className="!w-72" value={box.id} onChange={(e) => setBoxId(e.target.value)}>{b.data.boxes.map((x) => <option key={x.id} value={x.id}>{`${x.address}${x.unread ? ` (${x.unread})` : ""}`}</option>)}</Select>
        <Button variant="ghost" onClick={() => setMk(true)}>추가</Button><Button variant="ghost" onClick={() => setSet(true)}>설정</Button>
        {box.local !== "*" && <Button className="ml-auto" onClick={() => setDraft(EMPTY)}>메일 쓰기</Button>}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2"><div className="no-bar flex gap-1 overflow-x-auto">{FOLDERS.map(([k, l]) => <button key={k} onClick={() => setFolder(k)} className={cx("shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition", folder === k ? "bg-white text-[#05060a]" : "text-muted hover:bg-white/5 hover:text-white")}>{l}{k === "inbox" && box.unread > 0 && <span className="ml-1.5 text-accent">{box.unread}</span>}</button>)}</div><Input aria-label="메일 검색" value={q} onChange={(e) => setQ(e.target.value)} placeholder="검색" className="ml-auto !w-48" /></div>
      {open ? <View id={open} folder={folder} back={() => { setOpen(null); void again(); }} change={(p, ok) => change([open], p, ok)} reply={setDraft} me={box.address} /> : (
        <div className="overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
          {pick.length > 0 && <div className="flex flex-wrap items-center gap-4 border-b border-line bg-accent/10 px-5 py-3 text-sm"><b>{pick.length}통</b>{folder !== "sent" && <button onClick={() => void change(pick, { read: true })}>읽음</button>}{folder === "spam" || folder === "trash" ? <button onClick={() => void change(pick, { folder: "inbox" }, "받은 메일로 옮겼어요.")}>받은 메일로</button> : folder === "inbox" && <button onClick={() => void change(pick, { folder: "spam" }, "스팸으로 옮겼어요.")}>스팸</button>}<button className="text-bad" onClick={() => void (async () => { if (folder !== "trash") await change(pick, { folder: "trash" }, "휴지통으로 옮겼어요."); else if (await ask.confirm("완전히 지울까요? 되돌릴 수 없어요.")) await change(pick, { erase: true }, "지웠어요."); })()}>지우기</button></div>}
          {!list.data ? <div className="p-6"><Loading error={list.error} /></div> : rows.length ? <ul className="divide-y divide-line">{rows.map((m) => (
            <li key={m.id} className={cx("flex items-center gap-3 px-5 transition hover:bg-white/[0.03]", !m.read && "bg-white/[0.02]")}>
              <input type="checkbox" aria-label="고르기" checked={pick.includes(m.id)} onChange={(e) => setPick(e.target.checked ? [...pick, m.id] : pick.filter((x) => x !== m.id))} className="h-4 w-4 accent-[#8b6cff]" />
              <button aria-label={m.star ? "별표 빼기" : "별표"} onClick={() => void change([m.id], { star: !m.star })} className={cx("text-lg leading-none", m.star ? "text-[#ffd166]" : "text-white/20 hover:text-white/60")}>★</button>
              <button onClick={() => setOpen(m.id)} className="flex min-w-0 flex-1 items-center gap-4 py-3.5 text-left text-sm"><span className={cx("w-32 shrink-0 truncate sm:w-44", !m.read && "font-bold")}>{m.folder === "sent" ? m.toAddr : m.fromName || m.fromAddr}</span><span className="min-w-0 flex-1 truncate"><span className={cx(!m.read && "font-bold")}>{m.subject}</span><span className="hidden text-muted sm:inline"> {m.preview}</span></span>{m.files > 0 && <span className="text-xs text-muted">첨부 {m.files}</span>}<span className="shrink-0 text-xs text-muted">{when(m.createdAt)}</span></button>
            </li>))}</ul> : <div className="py-12 text-center">{/* eslint-disable-next-line @next/next/no-img-element */}{!q && <img src="/img/domains/mail.webp" alt="" className="mx-auto h-40" />}<p className="mt-2 text-sm text-muted">{q ? "찾는 메일이 없어요." : "비어 있어요."}</p></div>}
          {list.data?.more && <p className="border-t border-line py-3 text-center text-xs text-muted">최근 50통이에요. 검색하면 더 찾을 수 있어요.</p>}
        </div>
      )}
      <Write draft={draft} box={box} onClose={() => setDraft(null)} done={() => { setDraft(null); void again(); }} />
      <New open={mk} zones={b.data.zones} onClose={() => setMk(false)} done={(id) => { setMk(false); setBoxId(id); void b.reload(); }} />
      {set && <Settings key={box.id} box={box} busy={busy} onClose={() => setSet(false)} save={(p) => run("set", async () => { await act({ do: "update", box: box.id, ...p }); setSet(false); await b.reload(); }, "저장했어요.")} del={async () => { if (await ask.confirm(`${box.address} 메일함과 메일을 모두 지울까요? 되돌릴 수 없어요.`)) await run("del", async () => { await act({ do: "delete", box: box.id }); setSet(false); setBoxId(""); await b.reload(); }, "지웠어요."); }} />}
    </>
  );
}

function View({ id, folder, back, change, reply, me }: { id: string; folder: string; back: () => void; change: (p: Record<string, unknown>, ok?: string) => Promise<unknown>; reply: (d: Draft) => void; me: string }) {
  const d = useApi<Msg>(`/api/mailbox?id=${id}`), [pics, setPics] = useState(false), m = d.data;
  if (!m) return <Loading error={d.error} />;
  const quote = `\n\n\n${dt(m.createdAt)}, ${m.fromName || m.fromAddr}:\n${m.text.trim().split("\n").slice(0, 200).map((l) => `> ${l}`).join("\n")}`, re = /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`;
  const all = [...new Set([m.replyTo || m.fromAddr, ...`${m.toAddr}, ${m.cc ?? ""}`.split(",").map((x) => x.trim())])].filter((x) => x && x !== me);
  // 메일 속 프로그램은 돌지 않고, 바깥 그림은 눌러야 보인다 (열어 봤는지 몰래 알아내지 못하게)
  const doc = m.html && `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${pics ? " https:" : ""}; font-src data:"><base target="_blank"><style>body{font:15px/1.6 -apple-system,'Malgun Gothic',sans-serif;margin:20px;color:#1c1c1a;word-break:break-word}img{max-width:100%;height:auto}</style>${m.html}`;
  return (
    <article className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-center gap-3 text-sm"><button onClick={back} className="text-muted hover:text-white">← 목록</button><span className="ml-auto flex flex-wrap gap-2">{m.folder !== "sent" && <><Button size="sm" onClick={() => reply({ ...EMPTY, to: m.replyTo || m.fromAddr, subject: re, text: quote, replyId: m.id })}>답장</Button>{all.length > 1 && <Button size="sm" variant="ghost" onClick={() => reply({ ...EMPTY, to: all[0]!, cc: all.slice(1).join(", "), subject: re, text: quote, replyId: m.id })}>모두에게</Button>}</>}<Button size="sm" variant="ghost" onClick={() => reply({ ...EMPTY, subject: `Fwd: ${m.subject}`, text: quote })}>전달</Button>{m.folder === "inbox" && <Button size="sm" variant="ghost" onClick={() => void change({ folder: "spam" }, "스팸으로 옮겼어요.")}>스팸</Button>}{folder === "trash" || m.folder === "spam" ? <Button size="sm" variant="ghost" onClick={() => void change({ folder: "inbox" }, "받은 메일로 옮겼어요.")}>받은 메일로</Button> : null}{m.folder !== "trash" && <Button size="sm" variant="ghost" onClick={() => void change({ folder: "trash" }, "휴지통으로 옮겼어요.")}>지우기</Button>}</span></div>
      <h1 className="mt-5 text-2xl font-extrabold">{m.subject}</h1>
      <div className="mt-2 text-sm"><b>{m.fromName || m.fromAddr}</b> {m.fromName && <span className="text-muted">{m.fromAddr}</span>}<div className="mt-0.5 text-xs text-muted">받는 사람 {m.toAddr}{m.cc && ` · 참조 ${m.cc}`} · {dt(m.createdAt)}</div></div>
      {m.folder === "spam" && <p className="mt-4 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm">보낸 사람이 확인되지 않았어요. 링크를 누르지 마세요.</p>}
      {m.files.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{m.files.map((f) => <a key={f.i} href={`/api/mailbox?id=${m.id}&file=${f.i}`} className="rounded-xl border border-line px-3 py-2 text-sm hover:border-accent/50">{f.name} <span className="text-xs text-muted">{kb(f.size)}</span></a>)}</div>}
      {doc ? <>{!pics && /<img[^>]+https?:/i.test(m.html!) && <button onClick={() => setPics(true)} className="mt-4 text-sm font-semibold text-[#c4b5fd]">그림 보기</button>}<iframe title="메일 내용" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={doc} className="mt-4 h-[60vh] w-full rounded-2xl bg-white" /></> : <div className="mt-5 whitespace-pre-wrap break-words border-t border-line pt-5 text-[15px] leading-relaxed">{m.text}</div>}
    </article>
  );
}

function Write({ draft, box, onClose, done }: { draft: Draft | null; box: Box; onClose: () => void; done: () => void }) {
  const [f, setF] = useState<Draft>(EMPTY), [files, setFiles] = useState<File[]>([]), [busy, setBusy] = useState(false), pick = useRef<HTMLInputElement>(null);
  useEffect(() => { if (draft) { setF(draft); setFiles([]); } }, [draft]);
  const close = async () => { if (f.text === draft?.text && f.to === draft?.to && !files.length || await ask.confirm("쓰던 메일을 지울까요?")) onClose(); };
  const send = async () => {
    setBusy(true);
    try {
      if (files.reduce((n, x) => n + x.size, 0) > 15 * 1048576) throw new Error("첨부 파일은 모두 15MB까지예요.");
      const enc = await Promise.all(files.map((x) => new Promise<{ name: string; type: string; data: string }>((ok, no) => { const r = new FileReader(); r.onload = () => ok({ name: x.name, type: x.type, data: String(r.result).split(",")[1] ?? "" }); r.onerror = () => no(new Error("파일을 읽지 못했어요.")); r.readAsDataURL(x); })));
      await act({ do: "send", box: box.id, ...f, cc: f.cc || undefined, files: enc }); toast.ok("보냈어요."); done();
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!draft} onClose={() => void close()} title={box.address}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <Input autoFocus={!draft?.to} aria-label="받는 사람" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} placeholder="받는 사람" /><Input aria-label="참조" value={f.cc} onChange={(e) => setF({ ...f, cc: e.target.value })} placeholder="참조" /><Input aria-label="제목" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} placeholder="제목" />
        <textarea aria-label="내용" rows={10} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} className="w-full rounded-xl border border-line bg-white/[0.04] px-3.5 py-2.5 text-sm leading-relaxed outline-none focus:border-accent" />
        {files.length > 0 && <div className="flex flex-wrap gap-2 text-xs">{files.map((x, i) => <button type="button" key={i} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded-lg border border-line px-2.5 py-1.5 hover:border-bad">{x.name} {kb(x.size)} ✕</button>)}</div>}
        <input ref={pick} type="file" multiple className="hidden" onChange={(e) => { setFiles([...files, ...(e.target.files ?? [])].slice(0, 20)); e.target.value = ""; }} />
        <div className="flex justify-between"><Button type="button" variant="ghost" onClick={() => pick.current?.click()}>첨부</Button><Button loading={busy} disabled={!f.to.includes("@") || !f.subject.trim() || !f.text.trim()}>보내기</Button></div>
      </form>
    </Modal>
  );
}

function New({ open, zones, onClose, done }: { open: boolean; zones: { id: string; name: string }[]; onClose: () => void; done: (id: string) => void }) {
  const [f, setF] = useState({ zoneId: "", local: "", name: "" }), { busy, run } = useAction(), zone = zones.find((z) => z.id === f.zoneId) ?? zones[0];
  return (
    <Modal open={open} onClose={onClose} title="메일함 만들기">{zone ? <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run("new", async () => { const r = await api<{ id: string }>("/api/mailbox", { body: { do: "create", ...f, zoneId: zone.id } }); setF({ zoneId: "", local: "", name: "" }); done(r.id); }, "만들었어요."); }}>
      <Field label="주소"><div className="flex items-center gap-2"><Input autoFocus value={f.local} onChange={(e) => setF({ ...f, local: e.target.value.toLowerCase() })} placeholder="hello" /><span className="text-muted">@</span><Select aria-label="도메인" value={zone.id} onChange={(e) => setF({ ...f, zoneId: e.target.value })}>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</Select></div></Field>
      <Field label="보내는 이름"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="홍길동" maxLength={60} /></Field>
      <button type="button" className="text-sm text-[#c4b5fd]" onClick={() => setF({ ...f, local: "*" })}>나머지 주소 모두 받기 (*)</button>
      <Button className="w-full" loading={busy === "new"} disabled={!f.local}>만들기</Button></form> : <p className="text-sm text-muted">먼저 도메인을 연결해 주세요.</p>}</Modal>
  );
}
function Settings({ box, busy, onClose, save, del }: { box: Box; busy: string | null; onClose: () => void; save: (p: Record<string, unknown>) => Promise<unknown>; del: () => Promise<void> }) {
  const [f, setF] = useState({ name: box.name, signature: box.signature, autoReply: box.autoReply ?? "" }), area = "w-full rounded-xl border border-line bg-white/[0.04] px-3.5 py-2.5 text-sm outline-none focus:border-accent";
  return <Modal open onClose={onClose} title={box.address}><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save({ ...f, autoReply: f.autoReply || null }); }}><Field label="보내는 이름"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="서명"><textarea rows={3} className={area} value={f.signature} onChange={(e) => setF({ ...f, signature: e.target.value })} /></Field><Field label="자동 답장 (비우면 꺼요)"><textarea rows={3} className={area} value={f.autoReply} onChange={(e) => setF({ ...f, autoReply: e.target.value })} /></Field><div className="flex justify-between"><button type="button" className="text-sm text-muted hover:text-bad" onClick={() => void del()}>메일함 지우기</button><Button loading={busy === "set"}>저장</Button></div></form></Modal>;
}
