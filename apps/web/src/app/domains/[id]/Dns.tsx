"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { canProxy, EMPTY, problem, SERVICES, shortName, showValue, toBody, toForm, TYPES, type Form, type Rec, type RecType } from "@/lib/dnsRecord";
import { Badge, Button, Combo, Field, Input, Loading, Modal, Select, Toggle, useApi, useAction, ask, cx } from "@/components/ui";
import { DnsMove, DnsTools } from "./Care";
import { DnsBackup } from "./Tools";

/** 자주 쓰는 레코드. 누르면 칸이 채워진다 */
const PRESETS: [string, Partial<Form>][] = [
  ["웹사이트", { type: "A", name: "@", proxied: true }], ["마인크래프트 서버", { type: "SRV", service: "_minecraft", proto: "_tcp", priority: "0", weight: "5", port: "25565" }],
  ["메일 받기", { type: "MX", name: "@", priority: "10" }], ["사이트 소유 확인", { type: "TXT", name: "@" }], ["메일 사칭 막기", { type: "TXT", name: "_dmarc", value: "v=DMARC1; p=quarantine" }],
];
const VALUE: Record<RecType, [string, string]> = { A: ["IPv4 주소", "203.0.113.10"], AAAA: ["IPv6 주소", "2001:db8::1"], CNAME: ["연결할 도메인", "example.com"], MX: ["메일 서버", "mail.example.com"], TXT: ["내용", "google-site-verification=..."], SRV: ["대상 서버", "play.example.com"], CAA: ["인증 기관", "letsencrypt.org"], NS: ["네임서버", "ns1.example.com"] };
const box = "w-full rounded-xl border border-line bg-white/[0.04] px-3.5 py-2.5 text-sm outline-none transition focus:border-accent";

/** DNS 레코드: 종류를 고르면 필요한 칸만 하나씩 나온다 */
export function Dns({ id, name, live, locked }: { id: string; name: string; live: boolean; locked: boolean }) {
  const list = useApi<Rec[]>(`/api/zones/${id}/records`), { busy, run } = useAction(), [f, setF] = useState<Form>(EMPTY), [edit, setEdit] = useState<string | null>(null), [tried, setTried] = useState(false), [q, setQ] = useState(""), [win, setWin] = useState(false);
  if (!list.data) return <Loading error={list.error} />;
  const set = (p: Partial<Form>) => setF({ ...f, ...p }), why = problem(f), [label, hint] = VALUE[f.type], clear = () => { setF({ ...EMPTY, type: f.type }); setEdit(null); setTried(false); setWin(false); };
  const save = () => { setTried(true); if (why) return; void run("save", async () => { await api(`/api/zones/${id}/records`, { method: edit ? "PUT" : "POST", body: { ...toBody(f), ...(edit ? { recordId: edit } : {}) } }); clear(); await list.reload(); }, edit ? "레코드를 고쳤어요." : "레코드를 넣었어요."); };
  const full = f.type === "SRV" ? `${f.service || "_서비스"}.${f.proto}.${f.name && f.name !== "@" ? `${f.name}.` : ""}${name}` : f.name && f.name !== "@" ? `${f.name}.${name}` : name;
  const shown = list.data.filter((r) => `${r.type} ${r.name} ${r.content}`.toLowerCase().includes(q.trim().toLowerCase()));
  const number = (k: "priority" | "weight" | "port", l: string, h: string) => <Field label={l} hint={h}><Input inputMode="numeric" value={f[k]} onChange={(e) => set({ [k]: e.target.value.replace(/\D/g, "") })} maxLength={5} /></Field>;
  return (
    <>
      {locked && <p className="rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">관리 잠금이 켜져 있어요. &apos;관리 → 등록 · 보호&apos;에서 풀 수 있어요.</p>}
      {!locked && !live && <DnsMove id={id} reload={list.reload} />}
      <Modal open={win} onClose={clear} title={edit ? "레코드 고치기" : "레코드 추가"}>
          {!edit && <div className="flex flex-wrap gap-1.5">{PRESETS.map(([l, p]) => <button key={l} type="button" onClick={() => { setF({ ...EMPTY, ...p }); setTried(false); }} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-muted transition hover:border-accent hover:text-white">{l}</button>)}</div>}
          <form className="mt-5 space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <div><div role="radiogroup" aria-label="레코드 종류" className="flex flex-wrap gap-1.5">{TYPES.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.type === k} disabled={!!edit && f.type !== k} onClick={() => { set({ type: k, value: "", proxied: canProxy(k) }); setTried(false); }} className={cx("rounded-xl px-4 py-2 font-mono text-sm font-bold transition disabled:opacity-30", f.type === k ? "bg-white text-[#05060a]" : "bg-white/[0.06] text-muted hover:text-white")}>{l}</button>)}</div><p className="mt-2.5 text-sm text-muted">{TYPES.find(([k]) => k === f.type)![2]}</p></div>
            <div className="grid gap-4 sm:grid-cols-2">
              {f.type === "SRV" && <><Field label="서비스"><Combo value={f.service} onChange={(v) => set({ service: v })} options={SERVICES} placeholder="_minecraft" className={box} maxLength={40} /></Field><Field label="프로토콜"><Select aria-label="프로토콜" value={f.proto} onChange={(e) => set({ proto: e.target.value })}><option value="_tcp">TCP</option><option value="_udp">UDP</option><option value="_tls">TLS</option></Select></Field></>}
              <Field label="이름" hint="비우면 도메인 그대로예요."><Input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={f.type === "SRV" ? "play" : "www"} maxLength={200} /></Field>
              {f.type === "CAA" && <Field label="허용할 것"><Select aria-label="허용할 것" value={f.tag} onChange={(e) => set({ tag: e.target.value })}><option value="issue">모든 인증서 발급</option><option value="issuewild">와일드카드 인증서 발급</option><option value="iodef">문제가 있을 때 알림 받기</option></Select></Field>}
              <div className={cx(f.type === "TXT" && "sm:col-span-2")}><Field label={f.type === "CAA" && f.tag === "iodef" ? "알림 받을 주소" : label}>{f.type === "TXT" ? <textarea rows={3} value={f.value} onChange={(e) => set({ value: e.target.value })} placeholder={hint} maxLength={2048} className={cx(box, "font-mono")} /> : <Input value={f.value} onChange={(e) => set({ value: e.target.value })} placeholder={f.type === "CAA" && f.tag === "iodef" ? "mailto:admin@example.com" : hint} maxLength={253} />}</Field></div>
              {f.type === "SRV" && number("port", "포트", "서버가 쓰는 포트예요.")}
              {(f.type === "MX" || f.type === "SRV") && number("priority", "우선순위", "작은 숫자를 먼저 써요.")}
              {f.type === "SRV" && number("weight", "가중치", "우선순위가 같을 때 나누는 비율이에요.")}
              {!(canProxy(f.type) && f.proxied) && <Field label="저장 시간 (TTL)"><Select aria-label="저장 시간" value={f.ttl} onChange={(e) => set({ ttl: Number(e.target.value) })}>{[[1, "자동"], [60, "1분"], [300, "5분"], [3600, "1시간"], [86_400, "하루"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>}
            </div>
            {canProxy(f.type) && <Toggle checked={f.proxied} onChange={(v) => set({ proxied: v })} label="프록시 (서버 IP를 숨기고 공격을 막아요. 게임 서버는 꺼 주세요)" />}
            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4"><span className="min-w-0 flex-1 truncate font-mono text-xs text-muted" title={full}>{full}</span>{tried && why && <span role="alert" className="text-sm text-bad">{why}</span>}{edit && <Button type="button" variant="ghost" onClick={clear}>취소</Button>}<Button type="submit" loading={busy === "save"}>{edit ? "고치기" : "넣기"}</Button></div>
          </form>
      </Modal>
      <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">레코드 <span className="font-normal text-muted">{list.data.length}</span></h2>{!locked && <div className="flex flex-wrap gap-2"><DnsTools id={id} name={name} reload={list.reload} />{live && <DnsBackup id={id} reload={list.reload} />}<Button onClick={() => setWin(true)}>레코드 추가</Button></div>}</div>{list.data.length > 8 && <Input type="search" aria-label="레코드 찾기" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름이나 값으로 찾기" className="mt-4" />}
        {!list.data.length ? <div className="py-8 text-center">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/img/domains/dns.webp" alt="" className="mx-auto h-44" /><p className="mt-2 text-sm text-muted">아직 레코드가 없어요.</p></div> : (
          <ul className="mt-3 divide-y divide-line text-sm">
            {shown.map((r) => (
              <li key={r.id} className={cx("flex flex-wrap items-center gap-x-4 gap-y-1 py-3", edit === r.id && "opacity-50")}>
                <span className="w-16 shrink-0 rounded-md bg-white/10 py-0.5 text-center font-mono text-xs font-bold">{r.type}</span>
                <span className="w-40 shrink-0 truncate font-mono" title={r.name}>{shortName(r.name, name)}</span>
                <span className="min-w-0 flex-1 basis-48 truncate font-mono text-muted" title={r.content}>{showValue(r)}</span>
                {r.proxiable && <Badge tone={r.proxied ? "ok" : "muted"}>{r.proxied ? "IP 숨김" : "그대로"}</Badge>}
                {!locked && TYPES.some(([k]) => k === r.type) && <button className="text-xs text-muted hover:text-white" onClick={() => { setEdit(r.id); setF(toForm(r, name)); setTried(false); setWin(true); }}>고치기</button>}
                {!locked && <button className="text-xs text-muted hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`${r.type} ${shortName(r.name, name)} 레코드를 지울까요?`)) await run(`d${r.id}`, async () => { await api(`/api/zones/${id}/records`, { method: "DELETE", body: { recordId: r.id } }); if (edit === r.id) clear(); await list.reload(); }, "지웠어요."); })()}>지우기</button>}
              </li>))}
            {!shown.length && <li className="py-6 text-center text-muted">찾는 레코드가 없어요.</li>}
          </ul>)}
      </section>
    </>
  );
}
