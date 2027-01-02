"use client";
// 공지 · 블로그 글: 목록과 글쓰기. 단추로 꾸미고, 사진은 붙여 넣거나 골라서 올리고, 옆에서 바로 미리 본다
import { useEffect, useRef, useState } from "react";
import { api, dt } from "@/lib/api";
import { Badge, Button, Card, Field, Input, Loading, Modal, Table, Textarea, Toggle, ask, cx, toast, useAction, useApi } from "@/components/ui";
import { Markdown } from "@/components/Markdown";

type Kind = "blog" | "notice";
type Bar = { text: string; days: number | null; until?: string | null };
type Row = { bar: Bar | null; id: string; slug: string; title: string; kind: Kind; cover: string | null; pinned: boolean; published: boolean; publishedAt: string | null; updatedAt: string };
type Full = Row & { excerpt: string; content: string };
export type Tell = { title: string; body: string; url: string };
type Form = { bar: Bar | null; id: string | null; kind: Kind; title: string; content: string; excerpt: string; slug: string; cover: string | null; pinned: boolean; at: string; published: boolean };
const NAME: Record<Kind, string> = { notice: "공지사항", blog: "블로그" };
const blank = (kind: Kind): Form => ({ bar: { text: "", days: 7 }, id: null, kind, title: "", content: "", excerpt: "", slug: "", cover: null, pinned: false, at: "", published: false });
const COVERS = ["minecraft", "discord-bot", "apps", "sites", "database", "games", "vps", "ai", "c-free-plan", "c-backup", "c-web", "c-attach", "c-anywhere", "c-confirm", "c-verify", "telegram-bot", "teamspeak", "lavalink"];
const local = (d: string) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
/** 기간이 지난 한 줄은 꺼진 것으로 본다 */
const live = (b: Bar | null) => (b && (!b.until || new Date(b.until) > new Date()) ? b : null);
const send = (b: Bar | null) => b && { text: b.text, days: b.days };
const state = (p: Pick<Row, "published" | "publishedAt">): [string, "ok" | "warn" | "muted"] => (!p.published ? ["임시 저장", "muted"] : p.publishedAt && new Date(p.publishedAt) > new Date() ? ["예약", "warn"] : ["공개", "ok"]);

/** 사진을 가로 1600px 안으로 줄인다 */
async function shrink(file: File) {
  const img = await createImageBitmap(file), k = Math.min(1, 1600 / img.width, 2400 / img.height), c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/webp", 0.85);
}
const upload = async (file: File) => {
  if (!file.type.startsWith("image/")) throw new Error("사진 파일만 올릴 수 있어요.");
  return (await api<{ url: string }>("/api/admin/posts/image", { body: { data: await shrink(file) } })).url;
};

export function Posts({ start, tell }: { start?: string; tell: (p: Tell) => void }) {
  const list = useApi<Row[]>("/api/admin/posts");
  const [form, setForm] = useState<Form | null>(start === "new" ? blank("notice") : null), [show, setShow] = useState<Kind | "all">("all");
  const { busy, run } = useAction(), [line, setLine] = useState<{ id: string; title: string; bar: Bar | null } | null>(null);
  const edit = (id: string) => run(id, async () => { const p = await api<Full>(`/api/admin/posts/${id}`); setForm({ bar: live(p.bar), id: p.id, kind: p.kind, title: p.title, content: p.content, excerpt: p.excerpt, slug: p.slug, cover: p.cover, pinned: p.pinned, at: p.published && p.publishedAt && new Date(p.publishedAt) > new Date() ? local(p.publishedAt) : "", published: p.published }); });
  if (form) return <Editor first={form} close={() => { setForm(null); void list.reload(); }} tell={tell} />;
  const rows = list.data?.filter((p) => show === "all" || p.kind === show) ?? [];
  return (
    <Card title="공지 · 블로그 글" actions={<Button size="sm" onClick={() => setForm(blank(show === "blog" ? "blog" : "notice"))}>글 쓰기</Button>}>
      {!list.data ? <Loading error={list.error} /> : <>
        <div className="mb-4 flex gap-2">{(["all", "notice", "blog"] as const).map((k) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)} className={cx("rounded-full px-4 py-1.5 text-sm font-semibold transition", show === k ? "bg-white text-[#05060a]" : "bg-white/[0.06] text-muted hover:text-white")}>{k === "all" ? "전체" : NAME[k]}</button>)}</div>
        <Table empty="아직 쓴 글이 없어요." head={["제목", "올린 곳", "상태", "공개한 날", ""]} rows={rows.map((p) => {
          const [label, tone] = state(p);
          return [
            <button key="t" disabled={!!busy} className="text-left font-semibold hover:text-accent" onClick={() => void edit(p.id)}>{p.pinned && <Badge tone="brand">고정</Badge>} {p.title}{p.kind === "notice" && label !== "임시 저장" && live(p.bar) && <span className="mt-0.5 block text-xs font-normal text-muted">{p.bar!.text || p.title}</span>}</button>,
            NAME[p.kind], <Badge key="s" tone={tone}>{label}</Badge>, p.publishedAt ? dt(p.publishedAt) : "-",
            <span key="a" className="flex justify-end gap-4 text-sm">
              {p.kind === "notice" && p.published && <button className="whitespace-nowrap text-muted hover:text-white" onClick={() => setLine({ id: p.id, title: p.title, bar: live(p.bar) })}>한 줄 문구</button>}
              {label === "공개" && <a href={`/${p.kind}/${p.slug}`} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-white">보기</a>}
              <button className="text-muted hover:text-bad" onClick={async () => { if (await ask.confirm(`"${p.title}" 글을 지울까요? 되돌릴 수 없어요.`, { danger: true })) void run("del", async () => { await api(`/api/admin/posts/${p.id}`, { method: "DELETE" }); await list.reload(); }, "지웠어요."); }}>지우기</button>
            </span>,
          ];
        })} />
      </>}
      <Modal open={!!line} onClose={() => setLine(null)} title="한 줄 문구">
        {line && <div className="space-y-5">
          <BarFields title={line.title} bar={line.bar} set={(bar) => setLine({ ...line, bar })} />
          <Button className="w-full" loading={busy === "bar"} onClick={() => void run("bar", async () => { await api(`/api/admin/posts/${line.id}`, { method: "PATCH", body: { bar: send(line.bar) } }); setLine(null); await list.reload(); }, "저장했어요. 바로 바뀌어요.")}>저장하기</Button>
        </div>}
      </Modal>
    </Card>
  );
}

/** 대시보드와 홈에 보일 한 줄 */
function BarFields({ title, bar, set }: { title: string; bar: Bar | null; set: (b: Bar | null) => void }) {
  return (
    <div className="space-y-4">
      <Toggle checked={!!bar} onChange={(v) => set(v ? { text: "", days: 7 } : null)} label="대시보드와 홈에 한 줄로 보여 주기" />
      {bar && <>
        <Field label="보일 문구 (비우면 제목)"><Input value={bar.text} maxLength={80} placeholder={title || "공지 제목"} onChange={(e) => set({ ...bar, text: e.target.value })} /></Field>
        <div><span className="text-xs font-medium text-muted">보여 줄 기간</span><div className="mt-1.5 flex flex-wrap gap-2">{([[3, "3일"], [7, "7일"], [30, "30일"], [null, "끌 때까지"]] as const).map(([d, l]) => <button key={l} type="button" aria-pressed={bar.days === d} onClick={() => set({ ...bar, days: d })} className={cx("rounded-full border px-4 py-2 text-sm font-semibold transition", bar.days === d ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-white")}>{l}</button>)}</div></div>
      </>}
    </div>
  );
}

/** 글자를 꾸미는 단추: [이름, 앞, 뒤, 예시, 줄 맨 앞에 붙는지] */
const TOOLS: [string, string, string, string, boolean][] = [["큰 제목", "## ", "", "제목", true], ["작은 제목", "### ", "", "작은 제목", true], ["굵게", "**", "**", "굵은 글씨", false], ["목록", "- ", "", "내용", true], ["번호", "1. ", "", "내용", true], ["강조 상자", "> ", "", "꼭 알아 둘 내용", true]];

function Editor({ first, close, tell }: { first: Form; close: () => void; tell: (p: Tell) => void }) {
  const [f, setF] = useState(first), [saved, setSaved] = useState(JSON.stringify(first)), [view, setView] = useState<"write" | "see">("write"), [more, setMore] = useState(false), [up, setUp] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null), file = useRef<HTMLInputElement>(null), coverFile = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();
  const dirty = JSON.stringify(f) !== saved;
  useEffect(() => { if (!dirty) return; const stop = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", stop); return () => window.removeEventListener("beforeunload", stop); }, [dirty]);

  /** 고른 글자를 감싸거나 줄 앞에 붙인다 */
  const wrap = (a: string, b: string, sample: string, line: boolean) => {
    const el = area.current!, s = el.selectionStart, e = el.selectionEnd, v = f.content, pick = v.slice(s, e) || sample;
    const body = line ? pick.split("\n").map((x, i) => (a === "1. " ? `${i + 1}. ` : a) + x).join("\n") : a + pick + b;
    const gap = line && s > 0 && v[s - 1] !== "\n" ? "\n\n" : "";
    setF({ ...f, content: v.slice(0, s) + gap + body + v.slice(e) });
    requestAnimationFrame(() => { el.focus(); const from = s + gap.length + a.length; el.setSelectionRange(from, line ? s + gap.length + body.length : from + pick.length); });
  };
  const insert = (text: string) => setF((x) => { const at = area.current?.selectionStart ?? x.content.length, head = x.content.slice(0, at); return { ...x, content: `${head}${head && !head.endsWith("\n\n") ? "\n\n" : ""}${text}\n\n${x.content.slice(at)}` }; });
  const photo = async (fl: File | undefined, done: (url: string) => void) => { if (!fl) return; setUp(true); try { done(await upload(fl)); } catch (e) { toast.err(e); } finally { setUp(false); } };
  const link = async () => {
    const el = area.current!, s = el.selectionStart, e = el.selectionEnd, url = (await ask.prompt("연결할 주소를 적어 주세요.", "https://"))?.trim();
    if (!url) return;
    if (!/^(https?:\/\/|\/)\S+$/.test(url)) return toast.err(new Error("주소는 https:// 로 시작해야 해요."));
    setF((x) => ({ ...x, content: `${x.content.slice(0, s)}[${x.content.slice(s, e) || "여기를 눌러요"}](${url})${x.content.slice(e)}` }));
  };

  const save = (published: boolean) => run(published ? "pub" : "draft", async () => {
    const later = published && f.at && new Date(f.at) > new Date();
    const r = await api<Row>("/api/admin/posts", { body: { id: f.id, kind: f.kind, title: f.title, content: f.content, excerpt: f.excerpt, slug: f.slug, cover: f.cover, pinned: f.pinned, bar: send(f.bar), published, publishAt: later ? new Date(f.at).toISOString() : null } });
    const next = { ...f, id: r.id, slug: r.slug, published }; setF(next); setSaved(JSON.stringify(next));
    if (!published) return void toast.ok("임시 저장했어요. 아직 아무에게도 안 보여요.");
    if (later) { toast.ok("예약했어요. 그때 자동으로 공개돼요."); return close(); }
    toast.ok("글을 공개했어요.");
    if (!first.published && (await ask.confirm("회원에게도 알릴까요? 보내기 전에 내용과 받는 사람을 고를 수 있어요."))) return tell({ title: f.title, body: f.excerpt || f.title, url: `/${f.kind}/${r.slug}` });
    close();
  });
  const leave = async () => { if (!dirty || (await ask.confirm("저장하지 않은 내용이 있어요. 그냥 나갈까요?", { danger: true }))) close(); };
  const tool = "rounded-lg px-3 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white disabled:opacity-40";
  const empty = !f.title.trim() || !f.content.trim();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => void leave()} className="mr-auto text-sm font-semibold text-muted hover:text-white">← 글 목록</button>
        {!f.published && <Button variant="ghost" loading={busy === "draft"} disabled={!!busy || empty} onClick={() => void save(false)}>임시 저장</Button>}
        <Button loading={busy === "pub"} disabled={!!busy || empty} onClick={() => void save(true)}>{f.published ? "저장하기" : f.at && new Date(f.at) > new Date() ? "예약하기" : "공개하기"}</Button>
      </div>
      <div className="flex gap-2" role="group" aria-label="올릴 곳">{(["notice", "blog"] as Kind[]).map((k) => <button key={k} aria-pressed={f.kind === k} onClick={() => setF({ ...f, kind: k })} className={cx("flex-1 rounded-2xl border px-4 py-3 text-left transition sm:flex-none sm:px-6", f.kind === k ? "border-accent bg-accent/15" : "border-line text-muted hover:text-white")}><b className="block">{NAME[k]}</b><span className="text-xs text-muted">{k === "notice" ? "점검, 업데이트, 이용 안내" : "소식과 가이드"}</span></button>)}</div>
      <Input value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="제목" aria-label="제목" className="!rounded-2xl !px-5 !py-4 !text-xl font-bold" />

      <div className="overflow-hidden rounded-2xl border border-line bg-white/[0.03]">
        <div className="flex items-center gap-1 overflow-x-auto border-b border-line p-1.5 [scrollbar-width:thin]">
          {TOOLS.map(([label, a, b, s, line]) => <button key={label} disabled={view === "see"} className={cx(tool, "whitespace-nowrap max-xl:disabled:opacity-40")} onClick={() => wrap(a, b, s, line)}>{label}</button>)}
          <button disabled={view === "see"} className={cx(tool, "whitespace-nowrap")} onClick={() => void link()}>링크</button>
          <button disabled={up || view === "see"} className={cx(tool, "whitespace-nowrap")} onClick={() => file.current?.click()}>{up ? "올리는 중" : "사진"}</button>
          <button className="ml-auto whitespace-nowrap rounded-lg bg-white/10 px-4 py-2 text-sm font-semibold xl:hidden" onClick={() => setView(view === "see" ? "write" : "see")}>{view === "see" ? "계속 쓰기" : "미리보기"}</button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; void photo(x, (u) => insert(`![](${u})`)); }} />
        </div>
        <div className="grid xl:grid-cols-2">
          <textarea ref={area} value={f.content} maxLength={100000} aria-label="내용" placeholder="내용을 적어 주세요. 사진은 여기에 바로 붙여 넣어도 돼요." onChange={(e) => setF({ ...f, content: e.target.value })}
            onPaste={(e) => { const x = [...e.clipboardData.files].find((y) => y.type.startsWith("image/")); if (x) { e.preventDefault(); void photo(x, (u) => insert(`![](${u})`)); } }}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const x = e.dataTransfer.files[0]; if (x) { e.preventDefault(); void photo(x, (u) => insert(`![](${u})`)); } }}
            className={cx("h-[56vh] min-h-72 w-full resize-none bg-transparent p-5 text-base leading-7 outline-none", view === "see" && "max-xl:hidden")} />
          <div className={cx("h-[56vh] min-h-72 overflow-y-auto border-line px-5 py-1 xl:border-l", view === "write" && "max-xl:hidden")} aria-label="미리보기">{f.content.trim() ? <Markdown text={f.content} /> : <p className="py-5 text-muted">쓴 글이 여기에 보여요.</p>}</div>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-white/[0.03] p-4 sm:p-5">
        <b className="text-sm">대표 그림</b>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]">
          <button onClick={() => setF({ ...f, cover: null })} aria-pressed={!f.cover} className={cx("h-16 w-24 shrink-0 rounded-xl border text-xs font-semibold", !f.cover ? "border-accent bg-accent/15" : "border-line text-muted")}>{f.kind === "blog" ? "자동" : "없음"}</button>
          <button onClick={() => coverFile.current?.click()} disabled={up} className={cx("h-16 w-24 shrink-0 overflow-hidden rounded-xl border text-xs font-semibold", f.cover?.startsWith("/") ? "border-accent" : "border-dashed border-white/25 text-muted hover:text-white")}>{f.cover?.startsWith("/") ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.cover} alt="올린 사진" className="h-full w-full object-cover" /> : "사진 올리기"}</button>
          {COVERS.map((c) => <button key={c} onClick={() => setF({ ...f, cover: c })} aria-pressed={f.cover === c} aria-label={`그림 ${c}`} className={cx("h-16 w-24 shrink-0 overflow-hidden rounded-xl border-2", f.cover === c ? "border-accent" : "border-transparent opacity-70 hover:opacity-100")}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/img/thumb/${c}.webp`} alt="" loading="lazy" className="h-full w-full object-cover" /></button>)}
          <input ref={coverFile} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; void photo(x, (u) => setF((y) => ({ ...y, cover: u }))); }} />
        </div>
        {f.kind === "notice" && <div className="mt-4 space-y-4"><BarFields title={f.title} bar={f.bar} set={(bar) => setF({ ...f, bar })} /><Toggle checked={f.pinned} onChange={(v) => setF({ ...f, pinned: v })} label="공지 목록 맨 위에 고정하기" /></div>}
        <button aria-expanded={more} onClick={() => setMore(!more)} className="mt-4 text-sm font-semibold text-muted hover:text-white">{more ? "더 정하기 닫기" : "예약 · 요약 · 글 주소 정하기"}</button>
        {more && <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="예약 (비우면 바로 공개)"><Input type="datetime-local" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} /></Field>
          <Field label="글 주소 (비우면 자동)"><Input value={f.slug} maxLength={80} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} placeholder="예: winter-update" /></Field>
          <div className="sm:col-span-2"><Field label="목록에 보일 요약 (비우면 본문 앞부분)"><Textarea rows={2} className="font-sans" maxLength={200} value={f.excerpt} onChange={(e) => setF({ ...f, excerpt: e.target.value })} /></Field></div>
        </div>}
      </div>
    </div>
  );
}
