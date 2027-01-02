"use client";
// 관리자 도구: 통합 검색 · 바로가기 · 기능 켜고 끄기 · 엑셀 내려받기
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, krw } from "@/lib/api";
import { Badge, Button, Card, Input, Loading, Modal, Select, StatusBadge, Textarea, Toggle, Field, useAction, useApi, ask, cx } from "@/components/ui";
import { ko } from "./ko";

/* ───────── 통합 검색 ───────── */
type Hit = { id: string; title: string; sub?: string; krw?: number; status?: string };
type Found = { users: Hit[]; servers: Hit[]; orders: Hit[]; tickets: Hit[] };
const GROUP: [keyof Found, string][] = [["users", "회원"], ["servers", "서버"], ["orders", "주문"], ["tickets", "고객지원"]];

export function AdminSearch({ open }: { open: (sec: string, q: string) => void }) {
  const [q, setQ] = useState(""), [r, setR] = useState<Found | null>(null), [show, setShow] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (q.trim().length < 2) { setR(null); return; }
    let live = true;
    const id = setTimeout(() => { void api<Found>(`/api/admin/search?q=${encodeURIComponent(q.trim())}`).then((x) => { if (live) setR(x); }).catch(() => { if (live) setR(null); }); }, 250);
    return () => { live = false; clearTimeout(id); };
  }, [q]);
  useEffect(() => { const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setShow(false); }; document.addEventListener("pointerdown", out); return () => document.removeEventListener("pointerdown", out); }, []);
  const none = r && GROUP.every(([k]) => !r[k].length), row = "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-white/[0.07]";
  return (
    <div ref={box} className="relative z-20" onKeyDown={(e) => { if (e.key === "Escape") setShow(false); }}>
      <Input value={q} onFocus={() => setShow(true)} onChange={(e) => { setQ(e.target.value); setShow(true); }} placeholder="회원, 서버, 주문, 문의 검색" aria-label="관리자 검색" className="!rounded-2xl !py-3" />
      {show && r && (
        <div className="absolute inset-x-0 top-full mt-2 max-h-[60vh] overflow-y-auto rounded-2xl border border-line bg-[#12141c] p-2 shadow-2xl">
          {none && <p className="p-4 text-center text-sm text-muted">찾은 것이 없어요.</p>}
          {GROUP.filter(([k]) => r[k].length).map(([k, label]) => (
            <div key={k} className="pb-1"><div className="px-3 py-1.5 text-xs font-semibold text-muted">{label}</div>
              {r[k].map((x) => {
                const inner = <><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{k === "orders" ? `${ko(x.title)} ${krw(x.krw ?? 0)}` : x.title}</span>{x.sub && <span className="block truncate text-xs text-muted">{x.sub}</span>}</span>{x.status && <StatusBadge s={x.status} />}</>;
                if (k === "tickets") return <Link key={x.id} href={`/support/${x.id}`} className={row}>{inner}</Link>;
                return <button key={x.id} className={row} onClick={() => { setShow(false); open(k, x.id); }}>{inner}</button>;
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────── 바로가기 ───────── */
export function QuickActions({ go }: { go: (sec: string, start?: string) => void }) {
  const items: [string, string, string, string?][] = [
    ["글 쓰기", "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", "posts", "new"],
    ["메일 · 알림 보내기", "M4 6h16v12H4zM4 7l8 6 8-6", "broadcasts", "new"],
    ["점검 알리기", "M14.5 5.5a4 4 0 0 0 4.9 4.9L10 19.8 4.2 14z", "broadcasts", "check"],
    ["기능 켜고 끄기", "M8 7h8a5 5 0 0 1 0 10H8A5 5 0 0 1 8 7zM16 12h.01", "switches"],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {items.map(([label, d, sec, start]) => (
        <button key={label} onClick={() => go(sec, start)} className="flex items-center gap-3 rounded-2xl border border-line bg-white/[0.03] p-4 text-left text-sm font-bold transition hover:-translate-y-px hover:border-accent/60">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/20 text-accent"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg></span>{label}
        </button>
      ))}
    </div>
  );
}

/* ───────── 기능 켜고 끄기 ───────── */
type Sw = Record<"signup" | "order" | "free" | "ai" | "launch" | "gift", { on: boolean; message: string }>;
const SW: [keyof Sw, string, string][] = [
  ["launch", "서버 열기", "꺼져 있으면 체험 기간이에요. 가입만 받고 새 서버는 만들 수 없어요."],
  ["gift", "첫 달 무료 혜택", "서버를 열기 전에 가입하면 첫 달이 무료예요. 끄면 홈 화면의 안내와 혜택 페이지가 사라지고, 새로 가입하는 사람은 받지 못해요. 금액과 기간은 '첫 달 무료 · 쿠폰'에서 정해요."],
  ["signup", "회원 가입", "끄면 새로 가입할 수 없어요. 로그인은 그대로 돼요."],
  ["order", "새 주문", "끄면 새 서버와 도메인을 살 수 없어요. 연장은 그대로 돼요."],
  ["free", "무료 서버 만들기", "끄면 새 무료 서버를 만들 수 없어요. 쓰던 서버는 그대로예요."],
  ["ai", "AI", "끄면 회원이 서버 AI를 쓸 수 없어요."],
];
export function SwitchBoard() {
  const d = useApi<Sw>("/api/admin/switches");
  const { busy, run } = useAction();
  const [off, setOff] = useState<keyof Sw | null>(null), [msg, setMsg] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  const save = (id: keyof Sw, on: boolean, message: string) => run(id, async () => { await api("/api/admin/switches", { body: { id, on, message } }); await d.reload(); setOff(null); }, on ? "켰어요." : "껐어요.");
  const name = SW.find(([k]) => k === off)?.[1];
  return (
    <Card title="기능 켜고 끄기">
      <div className="divide-y divide-line">
        {SW.map(([k, label, why]) => {
          const s = d.data![k];
          return (
            <div key={k} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1"><div className="flex items-center gap-2 font-bold">{label}{!s.on && <Badge tone="bad">꺼짐</Badge>}</div><p className="mt-0.5 text-sm text-muted">{why}</p>{!s.on && s.message && <p className="mt-1 text-sm">안내: {s.message}</p>}</div>
              <Toggle checked={s.on} label="" disabled={!!busy} onChange={(v) => { if (v) void (async () => { if (k !== "launch" || (await ask.confirm("서버를 열까요? 누구나 서버를 만들고 살 수 있게 돼요. 처음 연 뒤에 가입한 사람은 1개월 무료를 받지 못해요."))) await save(k, true, s.message); })(); else if (k === "gift") void (async () => { if (await ask.confirm("첫 달 무료 혜택을 끌까요? 지금까지 가입한 사람은 그대로 받고, 이제부터 가입하는 사람은 받지 못해요.")) await save(k, false, ""); })(); else { setMsg(s.message); setOff(k); } }} />
            </div>
          );
        })}
      </div>
      <Modal open={!!off} onClose={() => setOff(null)} title={`${name ?? ""} 끄기`}>
        <div className="space-y-4">
          <Field label="회원에게 보여 줄 안내 (비우면 기본 안내)"><Textarea rows={3} className="font-sans" maxLength={200} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="예: 점검 중이에요. 오후 6시부터 다시 할 수 있어요." /></Field>
          <Button variant="danger" className="w-full" loading={!!busy} onClick={() => off && void save(off, false, msg)}>끄기</Button>
        </div>
      </Modal>
    </Card>
  );
}

/* ───────── 엑셀 내려받기 ───────── */
export function ExportButton({ kind }: { kind: "users" | "orders" | "servers" }) {
  const [open, setOpen] = useState(false), [days, setDays] = useState("30");
  return (
    <>
      <Button size="sm" variant="subtle" onClick={() => setOpen(true)}>엑셀 받기</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="엑셀로 내려받기">
        <div className="space-y-4">
          <Field label="기간"><Select value={days} onChange={(e) => setDays(e.target.value)}>{[["7", "최근 7일"], ["30", "최근 30일"], ["365", "최근 1년"], ["0", "전체"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          {kind !== "servers" && <p className="text-sm text-muted">회원 개인정보가 들어 있어요. 다 쓰면 파일을 지워 주세요.</p>}
          <a href={`/api/admin/export?kind=${kind}&days=${days}`} download onClick={() => setOpen(false)} className="block rounded-full bg-brand px-5 py-3 text-center text-sm font-semibold text-white transition hover:bg-brand2">내려받기</a>
        </div>
      </Modal>
    </>
  );
}

/* ───────── 여러 서버 한꺼번에 ───────── */
export function BulkBar({ ids, clear, done }: { ids: string[]; clear: () => void; done: () => void }) {
  const { busy, run } = useAction();
  const [ext, setExt] = useState(false), [days, setDays] = useState("1"), [reason, setReason] = useState("");
  const [failed, setFailed] = useState<string[]>([]);
  if (!ids.length && !failed.length) return null;
  const n = ids.length;
  const send = (body: Record<string, unknown>, what: string) => run(what, async () => {
    const r = await api<{ done: number; failed: string[] }>("/api/admin/servers", { body: { ...body, ids } });
    setFailed(r.failed); setExt(false); clear(); done(); return r;
  }, `${what} 요청을 마쳤어요.`);
  return (
    <div className="mb-4 space-y-2 rounded-2xl border border-accent/40 bg-accent/10 p-3">
      {n > 0 && <div className="flex flex-wrap items-center gap-2">
        <b className="mr-auto px-2 text-sm">{n}대 선택</b>
        {([["start", "켜기"], ["restart", "재시작"], ["stop", "끄기"]] as const).map(([signal, label]) => <Button key={signal} size="sm" variant="subtle" loading={busy === label} disabled={!!busy} onClick={async () => { if (await ask.confirm(`서버 ${n}대를 ${label} 할까요?`)) void send({ action: "power", signal }, label); }}>{label}</Button>)}
        <Button size="sm" disabled={!!busy} onClick={() => setExt(true)}>기간 연장</Button>
        <button onClick={clear} className="px-2 text-xs text-muted hover:text-white">선택 해제</button>
      </div>}
      {failed.length > 0 && <div className="flex items-start gap-2 px-2 text-sm text-warn"><span className="min-w-0 flex-1 break-words">{failed.length}대는 처리하지 못했어요: {failed.slice(0, 10).join(", ")}{failed.length > 10 ? " 등" : ""}</span><button onClick={() => setFailed([])} aria-label="닫기" className="text-muted hover:text-white">✕</button></div>}
      <Modal open={ext} onClose={() => setExt(false)} title={`${n}대 기간 연장`}>
        <div className="space-y-4">
          <Field label="더할 날"><div className="flex flex-wrap gap-2">{["1", "3", "7", "30"].map((d) => <button key={d} type="button" onClick={() => setDays(d)} className={cx("rounded-full border px-4 py-2 text-sm font-semibold", days === d ? "border-accent bg-accent/20" : "border-line text-muted")}>{d}일</button>)}<Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} aria-label="직접 입력" className="!w-24" /></div></Field>
          <Field label="사유"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 12월 30일 장애 보상" /></Field>
          <p className="text-sm text-muted">같은 사양을 나눠 쓰는 서버도 함께 연장돼요.</p>
          <Button className="w-full" loading={busy === "연장"} disabled={reason.trim().length < 2 || !(Number(days) >= 1 && Number(days) <= 365)} onClick={() => void send({ action: "extend", days: Math.round(Number(days)), reason }, "연장")}>연장하기</Button>
        </div>
      </Modal>
    </div>
  );
}
