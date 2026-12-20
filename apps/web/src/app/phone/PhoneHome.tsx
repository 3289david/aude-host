"use client";
import { useEffect, useState } from "react";
import { api, ago, dt } from "@/lib/api";
import { Badge, Button, Copy, Field, Input, Loading, Modal, Select, Table, Toggle, ask, toast, useAction, useApi } from "@/components/ui";
import { Fold, Folds } from "@/components/Fold";

type Perms = { view: boolean; power: boolean; console: boolean; backup: boolean };
type Line = { id: string; channel: "sms" | "telegram"; label: string; last4: string | null; verified: boolean; enabled: boolean; perms: Perms; serverIds: string[] | null; confirm: boolean; defaultServerId: string | null; lastUsedAt: string | null; createdAt: string };
type Call = { id: string; action: string; result: string; detail: string | null; server: string | null; line: string | null; createdAt: string };
type Ch = "sms" | "telegram" | "discord" | "mcp";
type Data = { number: string; max: number; remote: Record<Ch, boolean>; telegram: { ready: boolean; bot: string | null }; lines: Line[]; servers: { id: string; name: string }[]; calls: Call[] };
type Form = { label: string; perms: Omit<Perms, "view">; all: boolean; serverIds: string[]; confirm: boolean };

const ACTION: Record<string, string> = { verify: "번호 등록", list: "목록", status: "상태", start: "켜기", stop: "끄기", restart: "재시작", kill: "강제 종료", cmd: "콘솔 명령", logs: "로그", backup: "백업", lock: "잠금" };
const RESULT: Record<string, [string, "ok" | "warn" | "bad" | "muted"]> = { ok: ["완료", "ok"], asked: ["확인 기다림", "muted"], canceled: ["취소", "muted"], wrong: ["확인 틀림", "warn"], denied: ["권한 없음", "warn"], error: ["실패", "bad"] };
const PERMS: [keyof Form["perms"], string, string][] = [
  ["power", "켜고 끄기", "켜기 · 끄기 · 재시작 · 강제 종료"],
  ["console", "콘솔", "로그 보기, 콘솔에 명령 보내기"],
  ["backup", "백업", "지금 백업 만들기"],
];
const permText = (p: Perms) => [p.power && "켜고 끄기", p.console && "콘솔", p.backup && "백업"].filter(Boolean).join(" · ") || "보기만";

export function PhoneHome({ guide, mcpUrl, tokensUrl }: { guide: string; mcpUrl: string; tokensUrl: string }) {
  const d = useApi<Data>("/api/phone/lines");
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false), [tgOpen, setTgOpen] = useState(false), [mcpOpen, setMcpOpen] = useState(false);
  if (!d.data) return <Loading error={d.error} />;
  const { number, lines, servers, calls, max, remote, telegram } = d.data;
  const sms = lines.filter((l) => l.verified && l.channel === "sms"), tg = lines.filter((l) => l.verified && l.channel === "telegram");
  const flip = (ch: Ch, on: boolean) => run(`r${ch}`, async () => { await api("/api/phone/remote", { method: "PATCH", body: { channel: ch, on } }); await d.reload(); }, on ? "켰어요." : "껐어요.");
  const CHANNELS: { ch: Ch; name: string; text: string; action?: React.ReactNode }[] = [
    { ch: "sms", name: "문자", text: `${number} 으로 보내요`, action: <Button size="sm" variant="ghost" disabled={sms.length >= max} onClick={() => setAdding(true)}>번호 추가</Button> },
    { ch: "telegram", name: "텔레그램", text: telegram.ready ? `@${telegram.bot ?? "Audest 봇"} 과 대화해요` : "준비 중이에요", action: telegram.ready ? <Button size="sm" variant="ghost" onClick={() => setTgOpen(true)}>연결하기</Button> : undefined },
    { ch: "discord", name: "디스코드", text: "/연동 한 뒤 /서버상태 · /서버시작" },
    { ch: "mcp", name: "AI 도구 (MCP)", text: "Claude · Cursor 에서 서버를 다뤄요", action: <Button size="sm" variant="ghost" onClick={() => setMcpOpen(true)}>설정 보기</Button> },
  ];
  const patch = (l: Line, b: Record<string, unknown>, msg?: string) => run(`p${l.id}`, async () => { await api(`/api/phone/lines/${l.id}`, { method: "PATCH", body: b }); await d.reload(); }, msg);
  const scope = (l: Line) => (l.serverIds ? `서버 ${l.serverIds.length}개` : "모든 서버");

  return (
    <div className="space-y-12">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">원격으로 서버를 관리해요</h1>
          <p className="mt-2 text-muted">문자 · 텔레그램 · 디스코드 · AI 도구로 서버를 켜고 끄고 상태를 봐요.</p>
        </div>
        <a href={guide} className="text-sm font-semibold text-accent">사용법 →</a>
      </header>

      <section className="grid gap-3 sm:grid-cols-2">
        {CHANNELS.map((c) => (
          <div key={c.ch} className="rounded-3xl border border-line bg-white/[0.02] p-5">
            <div className="flex items-center justify-between gap-3"><b>{c.name}</b><Toggle checked={remote[c.ch]} label="" onChange={(v) => void flip(c.ch, v)} /></div>
            <p className="mt-1 text-sm text-muted">{c.text}</p>
            {c.action && remote[c.ch] && <div className="mt-3">{c.action}</div>}
          </div>
        ))}
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-extrabold">연결한 번호 · 텔레그램 <span className="text-sm font-normal text-muted">{sms.length + tg.length}</span></h2>
        </div>
        {sms.length + tg.length ? (
          <Folds>
            {[...sms, ...tg].map((l) => (
              <Fold key={l.id} title={l.channel === "telegram" ? l.label : l.last4 ? `${l.label} · 끝자리 ${l.last4}` : `${l.label} · 계정에서 인증한 번호`} sub={`${permText(l.perms)} · ${scope(l)}${l.confirm ? " · 예로 확인" : ""} · ${l.lastUsedAt ? `${ago(l.lastUsedAt)} 사용` : "아직 쓰지 않았어요"}`}
                actions={<Toggle checked={l.enabled} label="" onChange={(v) => void patch(l, { enabled: v }, v ? "다시 켰어요." : "멈췄어요.")} />}>
                <LineForm servers={servers} init={{ label: l.label, perms: { power: l.perms.power, console: l.perms.console, backup: l.perms.backup }, all: !l.serverIds, serverIds: l.serverIds ?? [], confirm: l.confirm }}
                  extra={(
                    <Field label="기본 서버" hint="서버 이름을 빼면 이 서버로 보내요.">
                      <Select value={l.defaultServerId ?? ""} onChange={(e) => void patch(l, { defaultServerId: e.target.value || null }, "기본 서버를 바꿨어요.")}>
                        <option value="">정하지 않음</option>
                        {servers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </Select>
                    </Field>
                  )}
                  submit="저장" loading={busy === `p${l.id}`}
                  onSubmit={(f) => patch(l, { label: f.label, perms: f.perms, serverIds: f.all ? null : f.serverIds, confirm: f.confirm }, "저장했어요.")} />
                <div className="mt-6 border-t border-line pt-4">
                  <Button variant="danger" loading={busy === `x${l.id}`} onClick={async () => { if (await ask.confirm(`'${l.label}' 연결을 지울까요? 여기로는 더 서버를 관리할 수 없어요.`)) await run(`x${l.id}`, async () => { await api(`/api/phone/lines/${l.id}`, { method: "DELETE" }); await d.reload(); }, "지웠어요."); }}>연결 지우기</Button>
                </div>
              </Fold>
            ))}
          </Folds>
        ) : (
          <div className="rounded-3xl border border-dashed border-line p-10 text-center">
            <p className="text-muted">아직 연결한 곳이 없어요.</p>
            <Button className="mt-4" onClick={() => setAdding(true)}>문자 번호 추가하기</Button>
          </div>
        )}
      </section>


      <section>
        <h2 className="mb-4 text-xl font-extrabold">최근 기록</h2>
        <div className="overflow-hidden rounded-3xl border border-line px-3 py-1">
          <Table empty="아직 원격으로 한 일이 없어요." head={["시간", "어디서", "한 일", "서버", "결과"]} rows={calls.map((c) => [
            <span key="t" className="whitespace-nowrap text-xs text-muted">{dt(c.createdAt)}</span>,
            <span key="l" className="text-xs">{c.line ?? "-"}</span>,
            <span key="a">{ACTION[c.action] ?? c.action}{c.action === "cmd" && c.detail ? <code className="ml-2 text-xs text-muted">{c.detail.replace(/^(명령|콘솔|cmd|run)\s*/i, "").slice(0, 40)}</code> : null}</span>,
            <span key="s" className="text-muted">{c.server ?? "-"}</span>,
            <Badge key="r" tone={RESULT[c.result]?.[1] ?? "muted"}>{RESULT[c.result]?.[0] ?? c.result}</Badge>,
          ])} />
        </div>
      </section>

      <AddLine open={adding} onClose={() => { setAdding(false); void d.reload(); }} number={number} servers={servers} />
      <TelegramLink open={tgOpen} onClose={() => { setTgOpen(false); void d.reload(); }} />
      <Modal open={mcpOpen} onClose={() => setMcpOpen(false)} title="AI 도구 (MCP)"><McpSetup url={mcpUrl} tokensUrl={tokensUrl} /></Modal>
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
        <div className="mb-2 text-xs font-medium text-muted">할 수 있는 일</div>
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
        <Toggle checked={f.confirm} label="켜고 끄기 전에 예 · 아니오로 묻기" onChange={(v) => setF({ ...f, confirm: v })} />
        <p className="ml-[60px] text-xs text-muted">끄면 확인 없이 바로 실행돼요.</p>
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
          <p className="text-sm text-muted">등록할 휴대폰으로 10분 안에 보내 주세요.</p>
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

function TelegramLink({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [link, setLink] = useState<{ id: string; url: string } | null>(null), [state, setState] = useState<"waiting" | "verified" | "expired">("waiting");
  useEffect(() => {
    if (!open) { setLink(null); setState("waiting"); return; }
    void api<{ id: string; url: string }>("/api/phone/telegram", { method: "POST" }).then(setLink, (e) => { toast.err(e); onClose(); });
  }, [open, onClose]);
  useEffect(() => {
    if (!link || state !== "waiting") return;
    const iv = setInterval(async () => {
      const r = await api<{ state: "waiting" | "verified" | "expired" | "gone" }>(`/api/phone/lines/${link.id}`).catch(() => null);
      if (r && r.state !== "waiting") setState(r.state === "gone" ? "expired" : r.state);
    }, 3000);
    return () => clearInterval(iv);
  }, [link, state]);
  return (
    <Modal open={open} onClose={onClose} title="텔레그램 연결">
      {!link ? <Loading /> : state === "verified" ? (
        <div className="py-4 text-center"><div className="text-4xl">✅</div><p className="mt-3 font-bold">연결했어요.</p><p className="mt-1 text-sm text-muted">텔레그램에서 &apos;목록&apos; 을 보내 보세요.</p><Button className="mt-5" onClick={onClose}>닫기</Button></div>
      ) : state === "expired" ? (
        <div className="py-4 text-center"><p className="font-bold">시간이 지났어요.</p><Button className="mt-5" onClick={onClose}>닫기</Button></div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">10분 안에 아래 버튼을 눌러 텔레그램에서 &apos;시작&apos; 을 눌러 주세요.</p>
          <a href={link.url} target="_blank" rel="noopener" className="block rounded-2xl bg-accent px-4 py-3 text-center font-semibold text-white">텔레그램 열기</a>
          <p className="flex items-center gap-2 text-sm text-muted"><span className="h-2 w-2 animate-pulse rounded-full bg-accent" />연결을 기다리는 중이에요.</p>
        </div>
      )}
    </Modal>
  );
}

function McpSetup({ url, tokensUrl }: { url: string; tokensUrl: string }) {
  const cfg = JSON.stringify({ mcpServers: { audest: { type: "http", url, headers: { Authorization: "Bearer aude_토큰" } } } }, null, 2);
  const cli = `claude mcp add --transport http audest ${url} --header "Authorization: Bearer aude_토큰"`;
  return (
    <div className="space-y-4 text-sm">
      <p className="text-muted">API 토큰을 만들고 AI 도구에 아래 주소를 넣으면 돼요. 토큰 권한에 맞는 일만 할 수 있어요.</p>
      <a href={tokensUrl} className="inline-block rounded-full border border-line px-4 py-2 font-semibold hover:bg-white/5">API 토큰 만들기</a>
      <div><div className="mb-1 text-xs text-muted">주소</div><div className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="min-w-0 flex-1 truncate">{url}</span><Copy text={url} /></div></div>
      <div><div className="mb-1 text-xs text-muted">Claude Code</div><div className="flex items-start gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{cli}</span><Copy text={cli} /></div></div>
      <div><div className="mb-1 text-xs text-muted">Cursor · 그 밖의 도구 (JSON)</div><div className="flex items-start gap-2 rounded-xl bg-black/30 px-3 py-2"><pre className="min-w-0 flex-1 overflow-x-auto font-mono text-xs">{cfg}</pre><Copy text={cfg} /></div></div>
    </div>
  );
}
