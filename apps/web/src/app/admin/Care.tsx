"use client";
// 고객 관리: 안내 보내기(알림함 · 이메일 · 문자 · 디스코드 공지 · 사이트 배너)와 회사 주소로 온 메일함
import { useEffect, useState } from "react";
import { api, dt } from "@/lib/api";
import { ko } from "./ko";
import { Button, Card, Input, Select, Textarea, Field, Table, Loading, useApi, useAction, Badge, Modal, Toggle, ask, cx } from "@/components/ui";

type Level = "info" | "warning" | "danger";
type Channel = "inbox" | "email" | "sms" | "discord" | "banner";
type Kind = "all" | "servers" | "paid" | "emails";
type Bc = { id: string; sendAt: string | null; title: string; body: string; channels: Channel[]; audience: { kind: Kind; emails?: string[]; nodeId?: string; category?: string }; ad: boolean; banner?: { level: Level; days: number } | null; look?: { art?: string | null; button?: { label: string; url: string } | null } | null; status: "SENDING" | "DONE" | "CANCELED"; total: number; done: number; counts: Record<string, number>; createdAt: string; finishedAt: string | null };
type Preview = { members: number; withPhone: number; smsReady: boolean };

const CH: Record<Channel, string> = { inbox: "알림함", email: "이메일", sms: "문자", discord: "디스코드 공지", banner: "사이트 배너" };
/** 사람마다가 아니라 한 번만 올리는 곳 */
const ONCE: Channel[] = ["discord", "banner"];
const KIND: Record<Kind, string> = { all: "모든 회원", servers: "서버를 쓰는 회원", paid: "결제한 적 있는 회원", emails: "이메일로 직접 고르기" };
const STATUS: Record<Bc["status"] | "LATER", [string, "ok" | "warn" | "muted"]> = { LATER: ["예약", "muted"], SENDING: ["보내는 중", "warn"], DONE: ["다 보냄", "ok"], CANCELED: ["취소함", "muted"] };

function result(b: Bc) {
  return b.channels.map((c) => {
    if (ONCE.includes(c)) return `${CH[c]} ${b.counts[`${c}.sent`] ? "올림" : b.counts[`${c}.fail`] ? "실패" : "-"}`;
    const s = b.counts[`${c}.sent`] ?? 0, f = b.counts[`${c}.fail`] ?? 0, k = b.counts[`${c}.skip`] ?? 0;
    return `${CH[c]} ${s.toLocaleString()}${f ? ` · 실패 ${f}` : ""}${k ? ` · 번호 없음 ${k}` : ""}`;
  }).join(" / ");
}

/** 자주 쓰는 공지 양식. 대괄호 자리만 고치면 된다 */
type Form = { title: string; body: string; ad: boolean; kind: Kind; emails: string; at: string; nodeId: string; category: string; level: Level; days: string; /** 메일 위쪽 그림: auto 는 알아서, none 은 없이 */ art: string; btn: string; url: string };
const EMPTY: Form = { title: "", body: "", ad: false, kind: "all", emails: "", at: "", nodeId: "", category: "", level: "info", days: "7", art: "auto", btn: "", url: "" };
/** 메일 위쪽 그림 */
const ARTS: [string, string][] = [["mail", "우편함"], ["gift", "선물"], ["welcome", "로켓"], ["server", "서버"], ["domain", "도메인"], ["team", "마을"], ["shield", "보호"], ["secure", "보안"], ["receipt", "결제"], ["expire", "노을"], ["crash", "점검"]];
/** 글을 올리고 "회원에게 알리기"를 눌렀을 때 */
const fromPost = (s?: string): Partial<Form> | null => { if (!s?.startsWith("post:")) return null; try { const p = JSON.parse(s.slice(5)) as { title: string; body: string; url: string }; return { title: p.title, body: p.body, btn: "글 읽기", url: p.url }; } catch { return null; } };
const TEMPLATES: Record<string, { label: string; ch: Channel[]; f: Partial<Form> }> = {
  check: { label: "점검", ch: ["inbox", "email", "banner"], f: { title: "[날짜] 서버 점검 안내", body: "안녕하세요, Audest예요.\n\n[날짜] [시작 시각]부터 [끝 시각]까지 서버를 점검해요.\n점검하는 동안 서버 접속이 잠시 끊길 수 있어요.\n\n불편을 드려 죄송해요.", kind: "servers", level: "warning", days: "2" } },
  outage: { label: "장애", ch: ["inbox", "banner"], f: { title: "지금 일부 서버 접속이 어려워요", body: "안녕하세요, Audest예요.\n\n[시각]부터 일부 서버에 접속하기 어려워요.\n원인을 찾아 고치고 있고, 해결되면 바로 알려 드릴게요.\n\n불편을 드려 죄송해요.", kind: "servers", level: "danger", days: "1" } },
  fixed: { label: "해결", ch: ["inbox", "banner"], f: { title: "서버 접속 문제를 해결했어요", body: "안녕하세요, Audest예요.\n\n[시각]에 문제를 모두 해결했어요.\n아직 접속이 안 되면 서버를 다시 켜 보고, 그래도 안 되면 고객지원에 알려 주세요.\n\n기다려 주셔서 고마워요.", kind: "servers", level: "info", days: "1" } },
  update: { label: "업데이트", ch: ["inbox", "discord"], f: { title: "새 기능이 나왔어요", body: "안녕하세요, Audest예요.\n\n이번 업데이트로 [새 기능]을 쓸 수 있어요.\n[어디에서 쓰는지]에서 확인해 보세요." } },
  event: { label: "이벤트", ch: ["inbox", "email", "discord"], f: { title: "[이벤트 이름]", body: "안녕하세요, Audest예요.\n\n[기간] 동안 [혜택]을 드려요.\n\n참여 방법: [방법]", ad: true } },
};
const LEVEL: Record<Level, string> = { info: "안내", warning: "주의", danger: "긴급" };
const CATS = ["MINECRAFT", "DISCORD_BOT", "TELEGRAM_BOT", "GAME", "APP", "DATABASE", "LAVALINK", "VOICE", "GENERAL"];
const again = (b: Bc): Partial<Form> => ({ title: b.title, body: b.body, ad: b.ad, kind: b.audience.kind, emails: b.audience.emails?.join("\n") ?? "", nodeId: b.audience.nodeId ?? "", category: b.audience.category ?? "", level: b.banner?.level ?? "info", days: String(b.banner?.days ?? 7), art: b.look?.art === null ? "none" : b.look?.art ?? "auto", btn: b.look?.button?.label ?? "", url: b.look?.button?.url ?? "" });

export function Broadcasts({ start }: { start?: string }) {
  const list = useApi<Bc[]>("/api/admin/broadcasts");
  const [open, setOpen] = useState(!!start), [copy, setCopy] = useState<Bc | null>(null), [view, setView] = useState<Bc | null>(null);
  const { run } = useAction();
  const sending = list.data?.some((b) => b.status === "SENDING");
  // 보내는 중이면 5초마다 진행을 새로
  useEffect(() => { if (!sending) return; const id = setInterval(() => void list.reload(), 5000); return () => clearInterval(id); }, [sending, list]);
  return (
    <Card title="메일 · 알림 보내기" actions={<Button size="sm" onClick={() => { setCopy(null); setOpen(true); }}>새로 쓰기</Button>}>
      {!list.data ? <Loading error={list.error} /> : <Table empty="아직 보낸 것이 없어요." head={["제목", "받는 사람", "진행", "결과", "상태", "보낸 때", ""]} rows={list.data.map((b) => [
        <button key="t" className="text-left font-semibold hover:text-accent" onClick={() => setView(b)}>{b.ad && <Badge tone="warn">광고</Badge>} {b.title}</button>,
        KIND[b.audience.kind],
        `${b.done.toLocaleString()} / ${b.total.toLocaleString()}`,
        <span key="r" className="text-xs text-muted">{result(b)}</span>,
        (() => { const k = b.status === "SENDING" && b.sendAt && new Date(b.sendAt) > new Date() ? "LATER" : b.status; return <Badge key="s" tone={STATUS[k][1]}>{STATUS[k][0]}</Badge>; })(),
        b.sendAt && new Date(b.sendAt) > new Date() ? `${dt(b.sendAt)} 예약` : dt(b.createdAt),
        b.status === "SENDING" ? <button key="c" className="text-xs text-bad" onClick={async () => { if (await ask.confirm(b.sendAt && new Date(b.sendAt) > new Date() ? "예약을 취소할까요?" : "남은 사람에게 보내지 않을까요?")) void run("cancel", async () => { await api("/api/admin/broadcasts", { body: { do: "cancel", id: b.id } }); await list.reload(); }, "멈췄어요."); }}>멈추기</button> : null,
      ])} />}
      <Compose key={copy?.id ?? "new"} open={open} from={copy} template={start} onClose={() => setOpen(false)} onSent={() => { setOpen(false); void list.reload(); }} />
      <Modal open={!!view} onClose={() => setView(null)} title={view?.title ?? ""}>
        {view && <div className="space-y-3 text-sm">
          <div className="text-muted">{view.channels.map((c) => CH[c]).join(" · ")} · {KIND[view.audience.kind]}{view.audience.emails ? ` ${view.audience.emails.length}명` : ""}</div>
          <p className="whitespace-pre-wrap rounded-xl bg-white/[0.04] p-4">{view.body}</p>
          <div className="text-xs text-muted">{result(view)}</div>
          <Button size="sm" variant="subtle" onClick={() => { setCopy(view); setView(null); setOpen(true); }}>이 내용으로 다시 쓰기</Button>
        </div>}
      </Modal>
    </Card>
  );
}

function Compose({ open, from, template, onClose, onSent }: { open: boolean; from: Bc | null; template?: string; onClose: () => void; onSent: () => void }) {
  const post = from ? null : fromPost(template), first = from || post ? null : TEMPLATES[template ?? ""];
  const [f, setF] = useState<Form>({ ...EMPTY, ...(from ? again(from) : post ?? first?.f) });
  const [ch, setCh] = useState<Channel[]>(from?.channels ?? first?.ch ?? ["inbox", "email"]);
  const nodes = useApi<{ id: string; name: string }[]>(open ? "/api/admin/r/nodes" : null);
  const apply = async (id: string) => {
    const x = TEMPLATES[id]!;
    if ((f.title || f.body) && !Object.values(TEMPLATES).some((y) => y.f.title === f.title && y.f.body === f.body) && !(await ask.confirm("지금 쓴 내용을 양식으로 바꿀까요?"))) return;
    setF({ ...EMPTY, at: f.at, nodeId: f.nodeId, category: f.category, ...x.f }); setCh(x.ch);
  };
  const blank = [...new Set(`${f.title}\n${f.body}`.match(/\[[^\]\n]{1,20}\]/g) ?? [])];
  const [pv, setPv] = useState<Preview | null>(null);
  const { busy, run } = useAction();
  const audience = { kind: f.kind, ...(f.kind === "emails" ? { emails: f.emails.split(/[\s,;]+/).filter(Boolean) } : {}), ...(f.kind === "servers" ? { ...(f.nodeId ? { nodeId: f.nodeId } : {}), ...(f.category ? { category: f.category } : {}) } : {}) };
  const key = JSON.stringify([audience, f.ad]);
  // 받는 사람 수를 바로 보여 준다
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => { void api<Preview>("/api/admin/broadcasts", { body: { do: "preview", audience, ad: f.ad } }).then(setPv).catch(() => setPv(null)); }, 300);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, open]);
  const sendAt = f.at ? new Date(f.at).toISOString() : null;
  const look = { art: f.art === "auto" ? undefined : f.art === "none" ? null : f.art, button: f.btn.trim() && f.url.trim() ? { label: f.btn.trim(), url: f.url.trim() } : null };
  const mail = ch.includes("email"), [html, setHtml] = useState(""), [see, setSee] = useState(false);
  // 메일이 실제로 어떻게 보이는지
  const seen = JSON.stringify([f.title, f.body, f.ad, look]);
  useEffect(() => {
    if (!open || !mail) return;
    const id = setTimeout(() => { void api<{ html: string }>("/api/admin/broadcasts", { body: { do: "render", title: f.title, body: f.body, ad: f.ad, look } }).then((r) => setHtml(r.html)).catch(() => undefined); }, 400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen, open, mail]);
  const draft = { look, title: f.title, body: f.body, channels: ch, audience, ad: f.ad, banner: ch.includes("banner") ? { level: f.level, days: Number(f.days) } : null, sendAt };
  const flip = (c: Channel) => setCh((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]));
  const people = ch.some((c) => !ONCE.includes(c));
  const send = async () => {
    if (blank.length && !(await ask.confirm(`${blank.slice(0, 4).join(", ")} 자리를 아직 안 바꿨어요. 그대로 보낼까요?`, { danger: true }))) return;
    const where = ch.map((c) => CH[c]).join(" · ");
    const when = f.at ? `${new Date(f.at).toLocaleString("ko-KR")}에 ` : "";
    if (!(await ask.confirm(people ? `${when}${(pv?.members ?? 0).toLocaleString()}명에게 ${where}로 보낼까요?${f.at ? " 예약은 보내기 전에 멈출 수 있어요." : " 보내기 시작하면 되돌릴 수 없어요."}` : `${when}${where}에 올릴까요?`))) return;
    const r = await run("send", () => api("/api/admin/broadcasts", { body: { do: "send", ...draft } }), f.at ? "예약했어요." : "보내기 시작했어요.");
    if (r) { setF(EMPTY); onSent(); }
  };
  return (
    <Modal open={open} onClose={onClose} title="메일 · 알림 쓰기">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">{Object.entries(TEMPLATES).map(([id, x]) => <button key={id} type="button" onClick={() => void apply(id)} className="rounded-full bg-white/[0.07] px-4 py-1.5 text-sm font-semibold text-white/85 transition hover:bg-white/[0.14]">{x.label}</button>)}</div>
        <Field label="제목"><Input value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="예: 12월 28일 새벽 점검 안내" /></Field>
        <Field label="내용"><Textarea rows={7} className="font-sans" value={f.body} maxLength={5000} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="버튼 글자 (없어도 돼요)"><Input value={f.btn} maxLength={30} onChange={(e) => setF({ ...f, btn: e.target.value })} placeholder="예: 자세히 보기" /></Field>
          <Field label="버튼을 누르면 열 주소"><Input value={f.url} maxLength={500} onChange={(e) => setF({ ...f, url: e.target.value.trim() })} placeholder="https://" /></Field>
        </div>
        <Field label="보낼 곳">
          <div className="flex flex-wrap gap-2">{(Object.keys(CH) as Channel[]).map((c) => (
            <button key={c} type="button" onClick={() => flip(c)} className={cx("rounded-full border px-4 py-1.5 text-sm font-semibold transition", ch.includes(c) ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-white")}>{CH[c]}</button>
          ))}</div>
        </Field>
        {mail && <div>
          <span className="text-xs font-medium text-muted">메일 그림</span>
          <div className="mt-1.5 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]">
            {[["auto", "자동"], ["none", "없음"]].map(([v, l]) => <button key={v} type="button" aria-pressed={f.art === v} onClick={() => setF({ ...f, art: v! })} className={cx("h-14 w-20 shrink-0 rounded-xl border text-xs font-semibold", f.art === v ? "border-accent bg-accent/15" : "border-line text-muted")}>{l}</button>)}
            {ARTS.map(([v, l]) => <button key={v} type="button" aria-label={l} aria-pressed={f.art === v} onClick={() => setF({ ...f, art: v })} className={cx("h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2", f.art === v ? "border-accent" : "border-transparent opacity-75 hover:opacity-100")}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/img/mail/${v}.jpg`} alt="" loading="lazy" className="h-full w-full object-cover" /></button>)}
          </div>
          <button type="button" aria-expanded={see} onClick={() => setSee(!see)} className="mt-1 text-sm font-semibold text-accent">{see ? "메일 미리보기 닫기" : "메일 미리보기"}</button>
          {see && html && <iframe title="메일 미리보기" srcDoc={html} sandbox="" className="mt-3 h-[26rem] w-full rounded-2xl border border-line bg-white" />}
        </div>}
        {people && <Field label="받는 사람"><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Kind })}>{(Object.keys(KIND) as Kind[]).map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</Select></Field>}
        {people && f.kind === "servers" && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="서버 종류"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">모든 종류</option>{CATS.map((c) => <option key={c} value={c}>{ko(c)}</option>)}</Select></Field>
          <Field label="노드"><Select value={f.nodeId} onChange={(e) => setF({ ...f, nodeId: e.target.value })}><option value="">모든 노드</option>{nodes.data?.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select></Field>
        </div>}
        {ch.includes("banner") && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="배너 색"><Select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value as Level })}>{(Object.keys(LEVEL) as Level[]).map((l) => <option key={l} value={l}>{LEVEL[l]}</option>)}</Select></Field>
          <Field label="배너를 보여 줄 기간"><Select value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })}>{["1", "2", "3", "7", "14", "30"].map((d) => <option key={d} value={d}>{d}일</option>)}</Select></Field>
          <div className={cx("rounded-xl px-4 py-2 text-center text-sm text-white sm:col-span-2", f.level === "danger" ? "bg-bad" : f.level === "warning" ? "bg-warn" : "bg-brand")}>{f.title || "배너 미리보기"}{f.title && f.body.trim() && f.body.trim().replace(/\s+/g, " ").length <= 100 ? ` · ${f.body.trim().replace(/\s+/g, " ")}` : ""}</div>
        </div>}
        {people && f.kind === "emails" && <Field label="이메일 (줄마다 또는 쉼표로)"><Textarea rows={4} value={f.emails} onChange={(e) => setF({ ...f, emails: e.target.value })} /></Field>}
        <Field label="예약 (비우면 바로)"><Input type="datetime-local" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} /></Field>
        <Toggle checked={f.ad} onChange={(v) => setF({ ...f, ad: v })} label="광고 · 이벤트 소식 (광고 받기에 동의한 회원에게만, 제목에 (광고)를 붙여요)" />
        <div className="rounded-xl bg-white/[0.04] px-4 py-3 text-sm">
          {!people ? "고른 곳에 한 번만 올라가요." : !pv ? "받는 사람을 세는 중이에요." : <>회원 <b>{pv.members.toLocaleString()}명</b>{ch.includes("sms") && <> · 문자는 번호가 있는 {pv.withPhone.toLocaleString()}명에게만 가요{!pv.smsReady && <span className="text-bad"> (문자 발송 설정이 아직 없어요)</span>}</>}</>}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="subtle" loading={busy === "test"} onClick={() => run("test", () => api("/api/admin/broadcasts", { body: { do: "test", ...draft } }), "나에게 보냈어요.")}>나에게 테스트</Button>
          <Button loading={busy === "send"} disabled={!ch.length || !!f.btn.trim() !== !!f.url.trim() || (people && !pv?.members)} onClick={() => void send()}>{f.at ? "예약하기" : "보내기"}</Button>
        </div>
      </div>
    </Modal>
  );
}

type Mail = { id: string; fromAddr: string; fromName: string | null; toAddr: string; subject: string; read: boolean; repliedAt: string | null; userId: string | null; createdAt: string };
type MailFull = Mail & { text: string; folder: Folder };
type Folder = "inbox" | "archive" | "spam";
const FOLDERS: [Folder, string][] = [["inbox", "받은 메일"], ["archive", "보관함"], ["spam", "스팸"]];

export function Inbox() {
  const [folder, setFolder] = useState<Folder>("inbox"), [q, setQ] = useState(""), [query, setQuery] = useState("");
  const list = useApi<{ mails: Mail[]; domains: string[] }>(`/api/admin/mails?folder=${folder}&q=${encodeURIComponent(query)}`, [folder, query]);
  const [sel, setSel] = useState<string | null>(null);
  const mail = useApi<MailFull>(sel ? `/api/admin/mails?id=${sel}` : null, [sel]);
  const [reply, setReply] = useState("");
  const { busy, run } = useAction();
  const move = (p: { folder?: Folder; erase?: boolean }, msg: string) => run("move", async () => { await api("/api/admin/mails", { body: { do: "move", ids: [sel], ...p } }); setSel(null); await list.reload(); }, msg);
  return (
    <Card title="받은 메일" actions={<form onSubmit={(e) => { e.preventDefault(); setQuery(q); }}><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="보낸 사람 · 제목" className="!py-1 text-xs" /></form>}>
      <div className="mb-4 flex gap-1">{FOLDERS.map(([id, label]) => <button key={id} onClick={() => setFolder(id)} className={cx("rounded-full px-4 py-1.5 text-sm font-semibold", folder === id ? "bg-accent/20 text-white" : "text-muted hover:text-white")}>{label}</button>)}</div>
      {!list.data ? <Loading error={list.error} /> : <>
        <Table empty={`${list.data.domains.map((d) => `@${d}`).join(", ")} 주소로 온 메일이 여기에 보여요.`} head={["보낸 사람", "제목", "받은 주소", "받은 때"]} rows={list.data.mails.map((m) => [
          <button key="f" onClick={() => { setSel(m.id); setReply(""); }} className={cx("text-left", !m.read && "font-bold text-white")}>{m.fromName ? `${m.fromName} ` : ""}<span className="text-muted">{m.fromAddr}</span>{m.userId && <Badge tone="brand">회원</Badge>}</button>,
          <button key="s" onClick={() => { setSel(m.id); setReply(""); }} className={cx("text-left", !m.read && "font-bold text-white")}>{m.subject}{m.repliedAt && <span className="ml-2 text-xs text-ok">답장함</span>}</button>,
          <span key="t" className="text-xs text-muted">{m.toAddr}</span>, dt(m.createdAt),
        ])} />
      </>}
      <Modal open={!!sel} onClose={() => { setSel(null); void list.reload(); }} title={mail.data?.subject ?? ""}>
        {!mail.data ? <Loading error={mail.error} /> : <div className="space-y-4 text-sm">
          <div className="text-muted">{mail.data.fromName ? `${mail.data.fromName} · ` : ""}{mail.data.fromAddr} → {mail.data.toAddr} · {dt(mail.data.createdAt)}</div>
          <pre className="max-h-[45vh] overflow-y-auto whitespace-pre-wrap break-words rounded-xl bg-white/[0.04] p-4 font-sans">{mail.data.text || "(내용 없음)"}</pre>
          <Textarea rows={5} className="font-sans" placeholder="답장 내용" value={reply} onChange={(e) => setReply(e.target.value)} />
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex gap-2">
              {mail.data.folder !== "archive" && <Button size="sm" variant="subtle" onClick={() => void move({ folder: "archive" }, "보관했어요.")}>보관</Button>}
              {mail.data.folder !== "inbox" && <Button size="sm" variant="subtle" onClick={() => void move({ folder: "inbox" }, "받은 메일로 옮겼어요.")}>받은 메일로</Button>}
              {mail.data.folder !== "spam" && <Button size="sm" variant="subtle" onClick={() => void move({ folder: "spam" }, "스팸으로 옮겼어요.")}>스팸</Button>}
              <Button size="sm" variant="danger" onClick={async () => { if (await ask.confirm("이 메일을 지울까요? 되돌릴 수 없어요.")) void move({ erase: true }, "지웠어요."); }}>삭제</Button>
            </div>
            <Button loading={busy === "reply"} disabled={!reply.trim()} onClick={() => run("reply", async () => { await api("/api/admin/mails", { body: { do: "reply", id: sel, text: reply } }); setReply(""); await mail.reload(); }, "답장했어요.")}>답장</Button>
          </div>
        </div>}
      </Modal>
    </Card>
  );
}
