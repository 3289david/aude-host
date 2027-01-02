"use client";
// 첫 달 무료 혜택의 조건과 쿠폰
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Badge, Button, Card, Field, Input, Loading, Modal, Table, Textarea, Toggle, ask, cx, toast, useAction, useApi } from "@/components/ui";

type Gift = { maxKrw: number; until: string | null; after: boolean; on: boolean; live: boolean; opened: boolean; used: number };
type Coupon = { id: string; code: string; percentOff: number | null; amountOff: number | null; maxUses: number | null; perUser: number; usedCount: number; minAmount: number; appliesTo: string[]; owner: string | null; ownerUserId: string | null; expiresAt: string | null };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
/** 한국 날짜로 (그날 밤 12시까지) */
const dayOf = (iso: string) => new Date(new Date(iso).getTime() - 1 + 9 * 3600_000).toISOString().slice(0, 10);
const endOf = (day: string) => new Date(new Date(`${day}T00:00:00+09:00`).getTime() + 86400_000).toISOString();
const chip = (on: boolean) => cx("rounded-full border px-4 py-2 text-sm font-semibold transition", on ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-white");

export function Coupons() { return <><GiftCard /><CouponList /></>; }

function GiftCard() {
  const d = useApi<Gift>("/api/admin/gift"), g = d.data;
  const [f, setF] = useState<{ krw: string; day: string; after: boolean } | null>(null);
  const { busy, run } = useAction();
  if (!g) return <Card title="첫 달 무료"><Loading error={d.error} /></Card>;
  const save = () => run("save", async () => { await api("/api/admin/gift", { body: { maxKrw: Number(f!.krw), until: f!.day ? endOf(f!.day) : null, after: f!.after } }); setF(null); await d.reload(); }, "저장했어요. 지금 가입하는 사람부터 적용돼요.");
  const facts = [["무료로 쓸 수 있는 서버", `30일 ${won(g.maxKrw)} 이하`], ["가입 기간", g.until ? `${dayOf(g.until).replace(/-/g, ". ")}까지` : "정하지 않음"], ["받는 사람", g.after ? "새로 가입하는 모든 사람" : "서버를 열기 전에 가입한 사람"], ["지금까지 쓴 사람", `${g.used.toLocaleString()}명`]];
  const why = g.live ? "" : !g.on ? "'기능 켜고 끄기'에서 혜택을 켜면 다시 시작돼요." : g.until && new Date(g.until) <= new Date() ? "가입 기간이 끝났어요. 기간을 늘리면 다시 시작돼요." : "서버를 연 뒤라서 새로 가입하는 사람은 받지 못해요.";
  return (
    <Card title={<span className="flex items-center gap-2">첫 달 무료 <Badge tone={g.live ? "ok" : "muted"}>{g.live ? "진행 중" : "멈춤"}</Badge></span>} actions={<Button size="sm" onClick={() => setF({ krw: String(g.maxKrw), day: g.until ? dayOf(g.until) : "", after: g.after })}>조건 바꾸기</Button>}>
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd className="mt-1 font-bold">{v}</dd></div>)}</dl>
      {why && <p className="mt-4 text-sm text-muted">{why}</p>}
      <Modal open={!!f} onClose={() => setF(null)} title="첫 달 무료 조건">
        {f && <div className="space-y-5">
          <Field label="얼마짜리 서버까지 무료인가요? (30일 요금)"><div className="flex flex-wrap items-center gap-2">{["3000", "6000", "9000", "12000"].map((n) => <button key={n} type="button" onClick={() => setF({ ...f, krw: n })} className={chip(f.krw === n)}>{won(Number(n))}</button>)}<Input type="number" min={500} max={100000} step={500} value={f.krw} onChange={(e) => setF({ ...f, krw: e.target.value })} aria-label="직접 적기" className="!w-32" /></div></Field>
          <Field label="언제까지 가입한 사람에게 줄까요? (비우면 정하지 않음)"><Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
          <Toggle checked={f.after} onChange={(v) => setF({ ...f, after: v })} label="서버를 연 뒤에 가입한 사람에게도 주기" />
          <p className="text-sm text-muted">이미 가입한 사람은 가입할 때의 조건 그대로 받아요. 금액을 올리면 그 사람들도 함께 올라가요.</p>
          <Button className="w-full" loading={busy === "save"} disabled={!(Number(f.krw) >= 500)} onClick={() => void save()}>저장하기</Button>
        </div>}
      </Modal>
    </Card>
  );
}

const USES = [["new", "새 서버", "NEW_SERVER"], ["renew", "연장", "RENEWAL"], ["upgrade", "업그레이드", "UPGRADE"]] as const;
type Use = (typeof USES)[number][0];
const EMPTY = { give: false, percent: true, value: "20", code: "", emails: "", uses: ["new", "renew", "upgrade"] as Use[], days: "30", maxUses: "", perUser: "1", minAmount: "" };

function CouponList() {
  const list = useApi<Coupon[]>("/api/admin/coupons");
  const [f, setF] = useState<typeof EMPTY | null>(null), [q, setQ] = useState("");
  const { busy, run } = useAction();
  const off = (c: Coupon) => (c.percentOff ? `${c.percentOff}%` : won(c.amountOff ?? 0));
  const over = (c: Coupon) => (c.expiresAt && new Date(c.expiresAt) <= new Date()) || (c.maxUses !== null && c.usedCount >= c.maxUses);
  const where = (c: Coupon) => (!c.appliesTo.length ? "모든 서버 주문" : USES.filter(([, , t]) => c.appliesTo.includes(t)).map(([, l]) => l).join(" · "));
  const make = () => run("make", async () => {
    const v = f!, n = Number(v.value);
    const r = await api<{ made: number; missing: string[] }>("/api/admin/coupons", { body: { do: "make", percent: v.percent ? n : null, amount: v.percent ? null : n, uses: v.uses, minAmount: Number(v.minAmount) || 0, days: v.days ? Number(v.days) : null, ...(v.give ? { emails: v.emails.split(/[\s,;]+/).filter(Boolean) } : { code: v.code, maxUses: Number(v.maxUses) || null, perUser: Number(v.perUser) || 1 }) } });
    setF(null); await list.reload();
    toast.ok(v.give ? `${r.made}명에게 쿠폰을 줬어요.` : "쿠폰을 만들었어요.");
    if (r.missing.length) await ask.confirm(`회원이 아니라서 못 준 이메일이 ${r.missing.length}개 있어요.\n${r.missing.slice(0, 10).join("\n")}`);
  });
  const rows = (list.data ?? []).filter((c) => !q || `${c.code} ${c.owner ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Card title="쿠폰" actions={<><Button size="sm" variant="ghost" onClick={() => setF({ ...EMPTY, give: true })}>회원에게 주기</Button><Button size="sm" onClick={() => setF(EMPTY)}>쿠폰 만들기</Button></>}>
      {!list.data ? <Loading error={list.error} /> : <>
        {list.data.length > 8 && <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="쿠폰 번호나 회원 이메일 찾기" aria-label="쿠폰 찾기" className="mb-4" />}
        <Table empty="쿠폰이 없어요." head={["쿠폰 번호", "할인", "쓸 수 있는 곳", "받은 회원", "쓴 횟수", "끝나는 날", ""]} rows={rows.map((c) => [
          <code key="c" className={cx("font-bold", over(c) && "opacity-50")}>{c.code}</code>, off(c), <span key="w" className="text-sm text-muted">{where(c)}{c.minAmount ? ` · ${won(c.minAmount)}부터` : ""}</span>, c.owner ?? (c.ownerUserId ? "탈퇴한 회원" : "누구나"),
          `${c.usedCount.toLocaleString()}${c.maxUses ? ` / ${c.maxUses.toLocaleString()}` : ""}`, c.expiresAt ? dt(c.expiresAt) : "없음",
          over(c) ? <Badge key="e" tone="muted">끝남</Badge> : <button key="e" className="text-sm text-muted hover:text-bad" onClick={async () => { if (await ask.confirm(`${c.code} 쿠폰을 끝낼까요? 이제부터 아무도 쓸 수 없어요.`, { danger: true })) void run("end", async () => { await api("/api/admin/coupons", { body: { do: "end", id: c.id } }); await list.reload(); }, "쿠폰을 끝냈어요."); }}>끝내기</button>,
        ])} />
      </>}
      <Modal open={!!f} onClose={() => setF(null)} title={f?.give ? "회원에게 쿠폰 주기" : "쿠폰 만들기"}>
        {f && <div className="space-y-5">
          <Field label="얼마나 할인할까요?"><div className="flex items-center gap-2"><Input type="number" min={1} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} className="!w-32 !text-lg font-bold" /><button type="button" className={chip(f.percent)} onClick={() => setF({ ...f, percent: true, value: "20" })}>%</button><button type="button" className={chip(!f.percent)} onClick={() => setF({ ...f, percent: false, value: "1000" })}>원</button></div></Field>
          {f.give ? <Field label="받을 회원의 이메일 (줄마다 하나씩, 200명까지)"><Textarea rows={4} value={f.emails} onChange={(e) => setF({ ...f, emails: e.target.value })} /></Field>
            : <Field label="쿠폰 번호 (비우면 자동)"><Input value={f.code} maxLength={30} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/\s/g, "") })} placeholder="예: NEWYEAR" /></Field>}
          <div><span className="text-xs font-medium text-muted">어디에 쓸 수 있나요?</span><div className="mt-1.5 flex flex-wrap gap-2">{USES.map(([id, l]) => <button key={id} type="button" aria-pressed={f.uses.includes(id)} className={chip(f.uses.includes(id))} onClick={() => setF({ ...f, uses: f.uses.includes(id) ? f.uses.filter((x) => x !== id) : [...f.uses, id] })}>{l}</button>)}</div></div>
          <div><span className="text-xs font-medium text-muted">사용 기간</span><div className="mt-1.5 flex flex-wrap gap-2">{[["7", "7일"], ["30", "30일"], ["90", "90일"], ["", "계속"]].map(([v, l]) => <button key={l} type="button" className={chip(f.days === v)} onClick={() => setF({ ...f, days: v! })}>{l}</button>)}</div></div>
          <div className="grid gap-4 sm:grid-cols-2">
            {!f.give && <><Field label="모두 몇 번 쓸 수 있나요? (비우면 제한 없음)"><Input type="number" min={1} value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })} /></Field>
            <Field label="한 사람이 몇 번 쓸 수 있나요?"><Input type="number" min={1} value={f.perUser} onChange={(e) => setF({ ...f, perUser: e.target.value })} /></Field></>}
            <Field label="최소 주문 금액 (비우면 없음)"><Input type="number" min={0} step={500} value={f.minAmount} onChange={(e) => setF({ ...f, minAmount: e.target.value })} /></Field>
          </div>
          {f.give && <p className="text-sm text-muted">받은 회원에게 알림함과 메일로 알려 줘요.</p>}
          <Button className="w-full" loading={busy === "make"} disabled={!(Number(f.value) > 0) || !f.uses.length || (f.give && !f.emails.trim())} onClick={() => void make()}>{f.give ? "쿠폰 주기" : "만들기"}</Button>
        </div>}
      </Modal>
    </Card>
  );
}
