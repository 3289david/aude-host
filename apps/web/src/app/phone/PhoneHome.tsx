"use client";
import { useEffect, useState } from "react";
import { api, ago, dt } from "@/lib/api";
import { Badge, Button, Copy, Field, Input, Loading, Modal, Select, Table, Toggle, ask, toast, useAction, useApi } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";

type Perms = { view: boolean; power: boolean; console: boolean; backup: boolean };
type Line = { id: string; label: string; last4: string | null; verified: boolean; enabled: boolean; perms: Perms; serverIds: string[] | null; confirm: boolean; defaultServerId: string | null; lastUsedAt: string | null; createdAt: string };
type Call = { id: string; action: string; result: string; detail: string | null; server: string | null; line: string | null; createdAt: string };
type Data = { number: string; max: number; lines: Line[]; servers: { id: string; name: string }[]; calls: Call[] };
type Form = { label: string; perms: Omit<Perms, "view">; all: boolean; serverIds: string[]; confirm: boolean };

const ACTION: Record<string, string> = { verify: "번호 등록", list: "목록", status: "상태", start: "켜기", stop: "끄기", restart: "재시작", kill: "강제 종료", cmd: "콘솔 명령", logs: "로그", backup: "백업", lock: "잠금" };
const RESULT: Record<string, [string, "ok" | "warn" | "bad" | "muted"]> = { ok: ["완료", "ok"], asked: ["확인 기다림", "muted"], wrong: ["확인 코드 틀림", "warn"], denied: ["권한 없음", "warn"], error: ["실패", "bad"] };
const PERMS: [keyof Form["perms"], string, string][] = [
  ["power", "켜고 끄기", "켜기 · 끄기 · 재시작 · 강제 종료"],
  ["console", "콘솔", "로그 보기, 콘솔에 명령 보내기"],
  ["backup", "백업", "지금 백업 만들기"],
];
const COMMANDS: [string, string, string][] = [
  ["목록", "목록", "다룰 수 있는 서버와 켜짐 · 꺼짐"],
  ["상태 [서버]", "상태 1", "켜진 시간, CPU, 메모리, 디스크"],
  ["주소 [서버]", "주소 마크", "접속 주소"],
  ["켜기 [서버]", "켜기 마크", "끄기 · 재시작 · 강제종료도 같아요"],
  ["로그 [서버]", "로그 봇", "최근 콘솔 로그 8줄"],
  ["명령 [서버] 내용", "명령 마크 say 곧 점검해요", "콘솔에 보내고 나온 글을 답장"],
  ["백업 [서버]", "백업 마크", "지금 백업 만들기"],
  ["기본 [서버]", "기본 마크", "다음부터 서버 이름을 빼도 돼요"],
  ["잠금", "잠금", "이 번호를 바로 멈춰요"],
  ["도움말 [명령]", "도움말 명령", "명령 설명"],
];

const permText = (p: Perms) => [p.power && "켜고 끄기", p.console && "콘솔", p.backup && "백업"].filter(Boolean).join(" · ") || "보기만";

export function PhoneHome({ guide }: { guide: string }) {
  const d = useApi<Data>("/api/phone/lines");
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  if (!d.data) return <Loading error={d.error} />;
  const { number, lines, servers, calls, max } = d.data;
  const patch = (l: Line, b: Record<string, unknown>, msg?: string) => run(`p${l.id}`, async () => { await api(`/api/phone/lines/${l.id}`, { method: "PATCH", body: b }); await d.reload(); }, msg);
  const scope = (l: Line) => (l.serverIds ? `서버 ${l.serverIds.length}개` : "모든 서버");

  return (
    <div className="space-y-12">
      <header className="grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">문자로 서버를 관리해요</h1>
          <p className="mt-2 max-w-xl text-muted">컴퓨터가 없어도 휴대폰 문자로 서버를 켜고 끄고, 로그를 보고, 콘솔에 명령을 보낼 수 있어요. 등록한 번호로 보낸 문자만 받아요.</p>
        </div>
        <div className="rounded-3xl border border-line bg-white/[0.03] px-6 py-4">
          <div className="text-xs text-muted">문자 보낼 번호</div>
          <div className="mt-1 flex items-center gap-2 text-2xl font-extrabold tracking-wide">{number}<Copy text={number.replace(/\D/g, "")} /></div>
        </div>
      </header>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-xl font-extrabold">등록한 번호</h2><p className="mt-1 text-sm text-muted">번호마다 할 수 있는 일과 다룰 서버를 따로 정해요. {max}개까지 등록할 수 있어요.</p></div>
          <Button disabled={lines.filter((l) => l.verified).length >= max} onClick={() => setAdding(true)}>번호 추가</Button>
        </div>
        {lines.some((l) => l.verified) ? (
          <Folds>
            {lines.filter((l) => l.verified).map((l) => (
              <Fold key={l.id} title={`${l.label} · 끝자리 ${l.last4}`} sub={`${permText(l.perms)} · ${scope(l)}${l.confirm ? " · 확인 코드 받기" : ""} · ${l.lastUsedAt ? `${ago(l.lastUsedAt)} 사용` : "아직 쓰지 않았어요"}`}
                actions={<Toggle checked={l.enabled} label="" onChange={(v) => void patch(l, { enabled: v }, v ? "다시 켰어요." : "멈췄어요.")} />}>
                <LineForm servers={servers} init={{ label: l.label, perms: { power: l.perms.power, console: l.perms.console, backup: l.perms.backup }, all: !l.serverIds, serverIds: l.serverIds ?? [], confirm: l.confirm }}
                  extra={(
                    <Field label="기본 서버" hint="서버 이름을 빼고 보내면 이 서버로 보내요. 문자로 '기본 서버이름' 을 보내도 바뀌어요.">
                      <Select value={l.defaultServerId ?? ""} onChange={(e) => void patch(l, { defaultServerId: e.target.value || null }, "기본 서버를 바꿨어요.")}>
                        <option value="">정하지 않음</option>
                        {servers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </Select>
                    </Field>
                  )}
                  submit="저장" loading={busy === `p${l.id}`}
                  onSubmit={(f) => patch(l, { label: f.label, perms: f.perms, serverIds: f.all ? null : f.serverIds, confirm: f.confirm }, "저장했어요.")} />
                <div className="mt-6 border-t border-line pt-4">
                  <Button variant="danger" loading={busy === `x${l.id}`} onClick={async () => { if (await ask.confirm(`'${l.label}' 번호를 지울까요? 이 번호로는 더 문자 관리를 할 수 없어요.`)) await run(`x${l.id}`, async () => { await api(`/api/phone/lines/${l.id}`, { method: "DELETE" }); await d.reload(); }, "지웠어요."); }}>번호 지우기</Button>
                </div>
              </Fold>
            ))}
          </Folds>
        ) : (
          <div className="rounded-3xl border border-dashed border-line p-10 text-center">
            <p className="text-muted">아직 등록한 번호가 없어요.</p>
            <Button className="mt-4" onClick={() => setAdding(true)}>첫 번호 추가하기</Button>
          </div>
        )}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["번호로 확인해요", "비밀번호를 외울 필요가 없어요. 등록할 때 그 휴대폰으로 인증 문자를 한 번 보내면 돼요."],
          ["바꾸는 명령은 한 번 더 확인해요", "켜고 끄거나 명령을 보내면 답장으로 확인 코드 4자리가 와요. 3분 안에 그 코드를 보내야 실행해요."],
          ["잃어버리면 바로 멈춰요", "다른 휴대폰으로 대시보드에 들어와 끄거나, 그 번호로 '잠금' 을 보내면 바로 멈춰요."],
        ].map(([h, p]) => <div key={h} className="rounded-3xl border border-line bg-white/[0.02] p-5"><h3 className="font-bold">{h}</h3><p className="mt-1.5 text-sm text-muted">{p}</p></div>)}
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><h2 className="text-xl font-extrabold">보낼 수 있는 명령</h2><p className="mt-1 text-sm text-muted">[서버] 자리에는 목록의 번호나 서버 이름(앞부분만 써도 돼요)을 넣어요. 서버가 하나면 빼도 돼요.</p></div>
          <a href={guide} className="text-sm font-semibold text-accent">자세한 사용법 →</a>
        </div>
        <div className="overflow-hidden rounded-3xl border border-line">
          <Table head={["명령", "예시", "하는 일"]} rows={COMMANDS.map(([c, e, w]) => [<code key="c" className="font-semibold">{c}</code>, <span key="e" className="inline-flex items-center gap-1.5"><code className="rounded-md bg-black/40 px-2 py-0.5 text-xs">{e}</code></span>, <span key="w" className="text-muted">{w}</span>])} />
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-xl font-extrabold">최근 기록</h2>
        <div className="overflow-hidden rounded-3xl border border-line px-3 py-1">
          <Table empty="아직 문자로 한 일이 없어요." head={["시간", "번호", "한 일", "서버", "결과"]} rows={calls.map((c) => [
            <span key="t" className="whitespace-nowrap text-xs text-muted">{dt(c.createdAt)}</span>,
            <span key="l" className="text-xs">{c.line ?? "-"}</span>,
            <span key="a">{ACTION[c.action] ?? c.action}{c.action === "cmd" && c.detail ? <code className="ml-2 text-xs text-muted">{c.detail.replace(/^(명령|콘솔|cmd|run)\s*/i, "").slice(0, 40)}</code> : null}</span>,
            <span key="s" className="text-muted">{c.server ?? "-"}</span>,
            <Badge key="r" tone={RESULT[c.result]?.[1] ?? "muted"}>{RESULT[c.result]?.[0] ?? c.result}</Badge>,
          ])} />
        </div>
      </section>

      <AddLine open={adding} onClose={() => { setAdding(false); void d.reload(); }} number={number} servers={servers} />
    </div>
  );
}

function LineForm({ servers, init, submit, loading, onSubmit, extra }: { servers: Data["servers"]; init: Form; submit: string; loading?: boolean; onSubmit: (f: Form) => unknown; extra?: React.ReactNode }) {
  const [f, setF] = useState<Form>(init);
  const flip = (id: string) => setF({ ...f, serverIds: f.serverIds.includes(id) ? f.serverIds.filter((x) => x !== id) : [...f.serverIds, id] });
  return (
    <div className="space-y-5">
      <Field label="이름" hint="예: 내 휴대폰, 친구 폰"><Input value={f.label} maxLength={30} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
      <div>
        <div className="mb-2 text-xs font-medium text-muted">할 수 있는 일 (목록 · 상태 · 주소 보기는 늘 돼요)</div>
        <div className="space-y-3">{PERMS.map(([k, name, hint]) => <div key={k}><Toggle checked={f.perms[k]} label={name} onChange={(v) => setF({ ...f, perms: { ...f.perms, [k]: v } })} /><p className="ml-[60px] text-xs text-muted">{hint}</p></div>)}</div>
      </div>
      <div>
        <Toggle checked={f.all} label="모든 서버" onChange={(v) => setF({ ...f, all: v })} />
        {!f.all && (
          <div className="mt-3 grid max-h-48 gap-1.5 overflow-y-auto rounded-2xl border border-line p-3 sm:grid-cols-2">
            {servers.length ? servers.map((s) => (
              <button key={s.id} type="button" onClick={() => flip(s.id)} className={`rounded-xl border px-3 py-2 text-left text-sm transition ${f.serverIds.includes(s.id) ? "border-accent bg-accent/15" : "border-line text-muted hover:text-white"}`}>{s.name}</button>
            )) : <p className="text-sm text-muted">켜진 서버가 없어요.</p>}
          </div>
        )}
      </div>
      <div>
        <Toggle checked={f.confirm} label="바꾸는 명령은 확인 코드 받기" onChange={(v) => setF({ ...f, confirm: v })} />
        <p className="ml-[60px] text-xs text-muted">끄면 켜기 · 끄기 · 명령이 문자 한 통으로 바로 실행돼요. 강제 종료는 늘 확인해요.</p>
      </div>
      {extra}
      <Button loading={loading} disabled={!f.label.trim() || (!f.all && !f.serverIds.length)} onClick={() => void onSubmit(f)}>{submit}</Button>
    </div>
  );
}

function AddLine({ open, onClose, number, servers }: { open: boolean; onClose: () => void; number: string; servers: Data["servers"] }) {
  const [step, setStep] = useState<{ id: string; code: string; until: string } | null>(null);
  const [state, setState] = useState<"waiting" | "verified" | "expired">("waiting");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) { setStep(null); setState("waiting"); } }, [open]);
  useEffect(() => {
    if (!step || state !== "waiting") return;
    const iv = setInterval(async () => {
      const r = await api<{ state: "waiting" | "verified" | "expired" | "gone" }>(`/api/phone/lines/${step.id}`).catch(() => null);
      if (r && r.state !== "waiting") setState(r.state === "gone" ? "expired" : r.state);
    }, 3000);
    return () => clearInterval(iv);
  }, [step, state]);
  const msg = step ? `인증 ${step.code}` : "";
  return (
    <Modal open={open} onClose={onClose} title="번호 추가">
      {!step ? (
        <LineForm servers={servers} init={{ label: "내 휴대폰", perms: { power: true, console: false, backup: false }, all: true, serverIds: [], confirm: true }} submit="다음" loading={busy}
          onSubmit={async (f) => {
            setBusy(true);
            try { setStep(await api("/api/phone/lines", { body: { label: f.label, perms: f.perms, serverIds: f.all ? null : f.serverIds, confirm: f.confirm } })); } catch (e) { toast.err(e); } finally { setBusy(false); }
          }} />
      ) : state === "verified" ? (
        <div className="py-4 text-center">
          <div className="text-4xl">✅</div>
          <p className="mt-3 font-bold">번호를 등록했어요.</p>
          <p className="mt-1 text-sm text-muted">이제 그 휴대폰으로 {number} 에 &apos;목록&apos; 을 보내 보세요.</p>
          <Button className="mt-5" onClick={onClose}>닫기</Button>
        </div>
      ) : state === "expired" ? (
        <div className="py-4 text-center">
          <p className="font-bold">시간이 지났어요.</p>
          <p className="mt-1 text-sm text-muted">처음부터 다시 해 주세요.</p>
          <Button className="mt-5" onClick={() => { setStep(null); setState("waiting"); }}>다시 하기</Button>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-muted">등록할 휴대폰으로 아래 내용을 문자로 보내 주세요. 10분 안에 보내면 돼요.</p>
          <div className="rounded-2xl border border-line bg-white/[0.03] p-4">
            <div className="text-xs text-muted">받는 번호</div>
            <div className="mt-1 flex items-center gap-2 text-xl font-extrabold">{number}<Copy text={number.replace(/\D/g, "")} /></div>
            <div className="mt-4 text-xs text-muted">보낼 내용</div>
            <div className="mt-1 flex items-center gap-2 font-mono text-2xl font-extrabold tracking-wider">{msg}<Copy text={msg} /></div>
          </div>
          <a href={`sms:${number.replace(/\D/g, "")}?body=${encodeURIComponent(msg)}`} className="block rounded-2xl bg-accent px-4 py-3 text-center font-semibold text-white md:hidden">문자 앱에서 바로 보내기</a>
          <p className="flex items-center gap-2 text-sm text-muted"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" />문자가 오기를 기다리는 중이에요. 이 창을 닫지 마세요.</p>
        </div>
      )}
    </Modal>
  );
}
