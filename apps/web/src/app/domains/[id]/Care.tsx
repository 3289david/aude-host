"use client";
import { useRef, useState } from "react";
import { api, dt, krw } from "@/lib/api";
import { Button, Input, Loading, Toggle, Copy, Modal, Field, Badge, useApi, useAction, ask, cx, toast, Select } from "@/components/ui";

import { Fold } from "@/components/Fold";

export type CareData = {
  purchased: boolean; registering: boolean; expiresAt: string | null; days: number | null; autoRenew: boolean; pricePerYear: number | null;
  protect: boolean; transferLock: boolean; whoisPrivacy: boolean; ours: string[]; customNs: string[] | null; live: string[]; pointed: boolean;
  checks: { id: string; ok: boolean; title: string; fix: string }[];
};

/** 중요한 일 전에 본인인지 한 번 더 확인한다 (2단계 인증 코드나 비밀번호) */
function useConfirm() {
  const [need, setNeed] = useState<{ title: string; go: (secret: string) => Promise<unknown> } | null>(null), [v, setV] = useState(""), [busy, setBusy] = useState(false);
  const me = useApi<{ totpEnabled: boolean; hasPassword: boolean }>("/api/me");
  const modal = (
    <Modal open={!!need} onClose={() => setNeed(null)} title={need?.title ?? ""}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await need!.go(v); setNeed(null); } catch (er) { toast.err(er); } finally { setBusy(false); setV(""); } }}>
        {me.data?.totpEnabled ? <Field label="인증 앱의 6자리 숫자나 백업 코드"><Input autoFocus value={v} onChange={(e) => setV(e.target.value)} autoComplete="one-time-code" /></Field>
          : me.data?.hasPassword ? <Field label="비밀번호"><Input autoFocus type="password" value={v} onChange={(e) => setV(e.target.value)} autoComplete="current-password" /></Field>
            : <p className="text-sm text-muted">계속할까요? 로그인한 지 15분이 지났으면 다시 로그인해야 해요.</p>}
        <Button className="w-full" loading={busy} disabled={!!(me.data?.totpEnabled || me.data?.hasPassword) && !v}>확인</Button>
      </form>
    </Modal>
  );
  return { modal, confirm: (title: string, go: (secret: string) => Promise<unknown>) => setNeed({ title, go }) };
}

export function Care({ id, name }: { id: string; name: string }) {
  const url = `/api/zones/${id}/care`;
  const c = useApi<CareData>(url);
  const { busy, run } = useAction();
  const { modal, confirm } = useConfirm();
  const [ns, setNs] = useState<string[] | null>(null), [code, setCode] = useState<string | null>(null), [years, setYears] = useState(1);
  if (!c.data) return <Loading error={c.error} />;
  const d = c.data, pass = d.checks.filter((x) => x.ok).length;
  type R = { done?: boolean; code?: string | null };
  const post = async (body: Record<string, unknown>, ok: string) => { const r = await api<R>(url, { body }); toast.ok(r.done === false ? "요청을 받았어요. 담당자가 처리하면 적용돼요." : ok); await c.reload(); return r; };
  const renew = () => run("renew", async () => { const r = await api<{ id: string }>("/api/orders", { body: { type: "DOMAIN", method: "GROBLE", payload: { renewZoneId: id, domain: name, years } } }); window.location.href = `/orders/${r.id}`; });
  const copyRow = (x: string) => <div key={x} className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2.5 font-mono text-sm"><span className="min-w-0 flex-1 truncate">{x}</span><Copy text={x} /></div>;
  return (
    <>
      {modal}
      <Fold title="보호 점검" sub="도메인을 지키는 설정이 켜져 있는지 봐요." value={`${pass} / ${d.checks.length}`} button="보기">
        <div className="h-2 overflow-hidden rounded-full bg-line"><div className="h-2 rounded-full bg-ok transition-[width] duration-700" style={{ width: `${(pass / d.checks.length) * 100}%` }} /></div>
        <ul className="mt-4 space-y-2.5 text-sm">{d.checks.map((x) => (
          <li key={x.id} className="flex items-start gap-3"><span aria-hidden="true" className={cx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold", x.ok ? "bg-ok/20 text-ok" : "bg-warn/20 text-warn")}>{x.ok ? "✓" : "!"}</span>
            <span className="min-w-0 flex-1">{x.ok ? x.title : x.fix}</span>
            {x.id === "spoof" && !x.ok && <Button size="sm" variant="ghost" loading={busy === "sp"} onClick={() => void run("sp", () => post({ kind: "spoof" }, "사칭 메일 막기를 켰어요."))}>켜기</Button>}</li>
        ))}</ul>
      </Fold>

      {d.purchased && (
        <Fold title="기간" sub="만료되면 사이트와 메일이 멈춰요." value={d.days !== null ? `${d.days}일 남음` : undefined} button="연장">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <div><div className="text-2xl font-extrabold">{d.expiresAt ? dt(d.expiresAt).replace(/ (오전|오후).*/, "") : "확인하는 중"}</div>{d.days !== null && <div className={cx("text-sm", d.days <= 30 ? "text-warn" : "text-muted")}>{d.days > 0 ? `${d.days}일 남았어요` : "만료됐어요"}</div>}</div>
            <div className="ml-auto flex items-center gap-2"><Select aria-label="연장할 기간" className="!w-44" value={years} onChange={(e) => setYears(Number(e.target.value))}>{[1, 2, 3, 5].map((y) => <option key={y} value={y}>{y}년 · {krw((d.pricePerYear ?? 0) * y)}</option>)}</Select><Button loading={busy === "renew"} disabled={d.registering} onClick={() => void renew()}>연장하기</Button></div>
          </div>
          <div className="mt-5 border-t border-line pt-4"><Toggle checked={d.autoRenew} onChange={(v) => void run("ar", () => post({ kind: "autoRenew", on: v }, v ? "자동 연장을 켰어요." : "자동 연장을 껐어요."))} label="자동 연장 (만료 15일 전부터 포인트로 1년 연장해요)" /></div>
        </Fold>
      )}

      <Fold title="네임서버" button="보기" sub={d.customNs ? "다른 네임서버를 쓰는 중이에요. Audest의 DNS, 보안, 메일 설정은 적용되지 않아요." : d.pointed ? "Audest 네임서버로 연결돼 있어요." : d.purchased ? "퍼지는 중이에요. 보통 몇 시간 걸려요." : "도메인을 산 곳에서 네임서버를 아래 주소로 바꿔 주세요."}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><div className="mb-2 text-xs text-muted">Audest 네임서버</div><div className="space-y-2">{d.ours.map(copyRow)}</div></div>
          <div><div className="mb-2 flex items-center gap-2 text-xs text-muted">지금 쓰는 네임서버 <Badge tone={d.pointed ? "ok" : "warn"}>{d.pointed ? "연결됨" : d.customNs ? "다른 네임서버" : "아직"}</Badge></div><div className="space-y-2">{d.live.length ? d.live.map((x) => <div key={x} className="truncate rounded-xl border border-line px-3 py-2.5 font-mono text-sm">{x}</div>) : <p className="text-sm text-muted">아직 찾을 수 없어요.</p>}</div></div>
        </div>
        {d.purchased ? (ns ? (
          <div className="mt-5 space-y-2 border-t border-line pt-5">
            <p className="text-sm text-muted">2개에서 6개까지 적어 주세요.</p>
            {ns.map((x, i) => <div key={i} className="flex gap-2"><Input aria-label={`네임서버 ${i + 1}`} value={x} onChange={(e) => setNs(ns.map((y, j) => (j === i ? e.target.value : y)))} placeholder={`ns${i + 1}.example.com`} />{ns.length > 2 && <button className="text-sm text-muted hover:text-bad" onClick={() => setNs(ns.filter((_, j) => j !== i))}>빼기</button>}</div>)}
            <div className="flex flex-wrap gap-2 pt-1">{ns.length < 6 && <Button variant="ghost" onClick={() => setNs([...ns, ""])}>+ 추가</Button>}<Button variant="ghost" onClick={() => setNs(null)}>취소</Button>
              <Button disabled={ns.filter((x) => x.trim()).length < 2} onClick={() => confirm("네임서버를 바꿀까요?", async (secret) => { await post({ kind: "ns", list: ns.filter((x) => x.trim()), secret }, "네임서버를 바꿨어요. 퍼지는 데 하루까지 걸려요."); setNs(null); })}>바꾸기</Button></div>
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-5"><Button variant="ghost" disabled={d.registering} onClick={() => setNs(d.customNs ?? ["", ""])}>다른 네임서버로 바꾸기</Button>{d.customNs && <Button onClick={() => confirm("Audest 네임서버로 되돌릴까요?", (secret) => post({ kind: "ns", list: null, secret }, "Audest 네임서버로 되돌렸어요."))}>Audest 네임서버로 되돌리기</Button>}</div>
        )) : !d.pointed && (
          <details className="mt-5 border-t border-line pt-5 text-sm"><summary className="cursor-pointer font-semibold">바꾸는 방법 보기</summary>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-muted"><li>DNS 탭에서 &apos;지금 레코드 가져오기&apos;를 먼저 눌러 주세요. 그래야 사이트와 메일이 끊기지 않아요.</li><li>도메인을 산 곳(가비아, 후이즈, 카페24 등)에 로그인해요.</li><li>도메인 관리에서 &apos;네임서버 설정&apos;을 열어요.</li><li>원래 있던 주소를 모두 지우고 Audest 네임서버 두 개를 넣어요.</li><li>저장하고 개요 탭에서 &apos;다시 확인&apos;을 눌러요. 하루까지 걸릴 수 있어요.</li></ol></details>
        )}
      </Fold>

      <Fold title="잠금" sub="실수나 해킹으로 바뀌지 않게 해요." value={d.protect ? "켜짐" : "꺼짐"}>
        <div className="space-y-4">
          <Toggle checked={d.protect} onChange={(v) => (v ? void run("pr", () => post({ kind: "protect", on: true }, "관리 잠금을 켰어요.")) : confirm("관리 잠금을 풀까요?", (secret) => post({ kind: "protect", on: false, secret }, "관리 잠금을 풀었어요.")))} label="관리 잠금 (DNS와 설정을 바꿀 수 없어요)" />
          {d.purchased && <>
            <Toggle checked={d.transferLock} onChange={(v) => (v ? void run("tl", () => post({ kind: "lock", on: true }, "이전 잠금을 켰어요.")) : confirm("이전 잠금을 끌까요?", (secret) => post({ kind: "lock", on: false, secret }, "이전 잠금을 껐어요.")))} label="이전 잠금 (다른 업체로 옮길 수 없어요)" />
            <Toggle checked={d.whoisPrivacy} onChange={(v) => void run("wp", () => post({ kind: "whois", on: v }, v ? "등록자 정보를 숨겼어요." : "등록자 정보 숨기기를 껐어요."))} label="등록자 정보 숨기기 (지원하는 도메인만)" />
          </>}
        </div>
      </Fold>

      {d.purchased && (
        <Fold title="다른 업체로 옮기기" sub="이전 잠금을 끄고 받은 코드를 옮길 업체에 넣어요. 산 지 60일이 지나야 옮길 수 있어요.">
          {code ? <div className="max-w-md">{copyRow(code)}<p className="mt-2 text-xs text-muted">이 코드를 아는 사람은 도메인을 가져갈 수 있어요. 남에게 보여 주지 마세요.</p></div>
            : <Button variant="ghost" disabled={d.transferLock || d.registering} onClick={() => confirm("인증 코드를 볼까요?", async (secret) => { const r = await api<R>(url, { body: { kind: "code", secret } }); if (r.code) setCode(r.code); else toast.ok("요청을 받았어요. 확인한 뒤 이메일로 보내 드려요."); })}>인증 코드 보기</Button>}
        </Fold>
      )}
    </>
  );
}

/** DNS 목록 위의 버튼: 서버 연결 · 한꺼번에 넣고 꺼내기 */
export function DnsTools({ id, name, reload }: { id: string; name: string; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const file = useRef<HTMLInputElement>(null);
  const servers = useApi<{ id: string; name: string; status: string }[]>("/api/servers");
  const [f, setF] = useState({ serverId: "", sub: "" }), [win, setWin] = useState<"" | "server" | "file">("");
  const url = `/api/zones/${id}/dns`;
  const list = (servers.data ?? []).filter((s) => s.status === "ACTIVE");
  return (
    <>
      <Button variant="ghost" onClick={() => setWin("server")}>서버 연결</Button><Button variant="ghost" onClick={() => setWin("file")}>가져오기 · 내보내기</Button>
      <Modal open={win === "server"} onClose={() => setWin("")} title="내 서버 연결하기"><p className="mb-4 text-sm text-muted">필요한 레코드를 대신 넣어 드려요.</p>
        {list.length ? (
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void run("cs", async () => { const r = await api<{ host: string }>(url, { body: { kind: "connect", ...f } }); toast.ok(`${r.host} 주소를 연결했어요.`); setWin(""); setF({ serverId: "", sub: "" }); await reload(); }); }}>
            <Select aria-label="서버" className="!w-48" value={f.serverId} onChange={(e) => setF({ ...f, serverId: e.target.value })}><option value="">서버 고르기</option>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            <Input aria-label="앞에 붙일 이름" value={f.sub} onChange={(e) => setF({ ...f, sub: e.target.value })} placeholder="play" className="!w-32" /><span className="text-sm text-muted">.{name}</span>
            <Button loading={busy === "cs"} disabled={!f.serverId}>연결하기</Button>
          </form>
        ) : <p className="text-sm text-muted">연결할 서버가 아직 없어요.</p>}
      </Modal>
      <Modal open={win === "file"} onClose={() => setWin("")} title="가져오기 · 내보내기"><p className="mb-4 text-sm text-muted">다른 DNS 서비스와 주고받는 BIND 형식의 파일이에요.</p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <a href={url} className="rounded-full border border-line px-4 py-2 font-semibold hover:bg-white/5">DNS 파일로 받기</a>
        <Button variant="ghost" loading={busy === "imp"} onClick={() => file.current?.click()}>DNS 파일 넣기</Button>
        <input ref={file} type="file" accept=".txt,.zone,.db,text/plain" className="hidden" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) void (async () => { if (await ask.confirm(`${x.name} 파일의 레코드를 모두 넣을까요?`)) await run("imp", async () => { const r = await api<{ added: number }>(url, { body: { kind: "import", text: await x.text() } }); toast.ok(`레코드 ${r.added}개를 넣었어요.`); await reload(); }); })(); }} />
      </div>
      </Modal>
    </>
  );
}

/** 네임서버를 바꾸기 전: 쓰던 레코드부터 가져온다 */
export function DnsMove({ id, reload }: { id: string; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction(), url = `/api/zones/${id}/dns`;
  return (
        <section className="rounded-3xl border border-accent/40 bg-accent/10 p-6">
          <h2 className="text-lg font-bold">DNS부터 옮겨 주세요</h2>
          <p className="mt-1 text-sm text-white/75">자주 쓰는 이름만 찾아요. 빠진 것이 없는지 목록을 꼭 확인해 주세요.</p>
          <Button className="mt-4" loading={busy === "scan"} onClick={() => void run("scan", async () => { const r = await api<{ added: number; found: number }>(url, { body: { kind: "scan" } }); toast.ok(r.added ? `레코드 ${r.added}개를 넣었어요.` : r.found ? "찾은 레코드가 이미 모두 들어 있어요." : "공개된 레코드를 찾지 못했어요."); await reload(); })}>지금 레코드 가져오기</Button>
        </section>
  );
}
