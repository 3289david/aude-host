"use client";
// 디스코드 봇 전용 화면. 메뉴마다 하나씩: 상태(자동 인식 · 자동 설정) / 환경변수 / 오류 / 초대 / 알림
import { useMemo, useState } from "react";
import { copyText } from "@/lib/copy";
import { api, dt } from "@/lib/api";
import { Loading, Modal, Toggle, useApi, useAction, cx, toast, ask } from "@/components/ui";
import type { BotScan, Lang } from "@aude/core/botScan";
import type { Trouble, Fix } from "@/lib/logHelp";
import type { TabProps } from "../types";
import { Env } from "./Env";

type Info = {
  connected: boolean; error?: string; state: string; running: boolean; lastCrashAt: string | null; crashes7d: number; autoRestart: boolean;
  bot?: { id: string; username: string; avatar: string }; appId?: string; guilds?: number; guildsMore?: boolean;
};
type Hook = { id: string; url: string; events: string[] };
const NAME: Record<Lang, string> = { node: "Node.js", bun: "Bun", python: "Python", java: "Java", rust: "Rust" };

const card = "rounded-3xl border border-line bg-white/[0.02]";
const primary = "rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40";
const ghost = "whitespace-nowrap rounded-full border border-white/20 px-4 py-2 text-sm font-semibold transition hover:border-white/50 disabled:opacity-40";
const field = "min-w-0 flex-1 rounded-2xl border border-white/15 bg-black/30 px-4 py-3 text-sm outline-none focus:border-accent";
const go = (main: string, sub?: string) => window.dispatchEvent(new CustomEvent("aude:goto", { detail: { main, sub } }));

/* ───────── 상태 ───────── */
export function BotStatus({ s, reload }: TabProps) {
  const info = useApi<Info>(`/api/servers/${s.id}/discord-bot`);
  const scan = useApi<BotScan>(s.permissions["files.read"] ? `/api/servers/${s.id}/bot` : null);
  const { busy, run } = useAction();
  const [win, setWin] = useState<"token" | "packages" | null>(null);
  const [res, setRes] = useState<{ done: string[]; left: string[] } | null>(null);
  if (!info.data) return <Loading error={info.error} />;
  const x = info.data, d = scan.data, w = s.permissions["files.write"];
  const again = () => Promise.all([info.reload(), scan.reload()]);

  const empty = d?.env.filter((e) => !e.optional && !e.set && e.name !== d.tokenVar) ?? [];
  const miss = d?.packages.missing ?? [], filled = d?.env.filter((e) => e.set).length ?? 0;
  const wrongLang = !!d?.lang && !!d.current && d.lang !== d.current;
  const wrongEntry = !!d?.entry && !!d.startup && !wrongLang && d.startup.value !== d.entry;
  const unread = !!d && d.lang === "node" && d.env.length > 0 && !d.loadsEnv && !!d.nodeArgs && !d.nodeArgs.value.includes("--env-file");
  // 자동 설정이 할 일이 있을 때만 버튼을 보인다
  const auto = w && !!d?.lang && !wrongLang && (miss.length > 0 || wrongEntry || unread || ((d.lang === "node" || d.lang === "bun") && !d.packages.file));
  const todo = d ? [!d.lang, wrongLang, wrongEntry, miss.length > 0, empty.length > 0].filter(Boolean).length : 0;

  const setup = () => run("auto", async () => { const r = await api<{ done: string[]; left: string[] }>(`/api/servers/${s.id}/bot`, { body: { action: "auto" } }); setRes(r); await again(); });
  const swap = async () => { if (d?.lang && await ask.confirm(`봇을 ${NAME[d.lang]} 로 바꿀까요? 파일은 그대로 있어요.`)) void run("swap", async () => { await api(`/api/servers/${s.id}/bot`, { body: { action: "switch", lang: d.lang } }); await Promise.all([again(), reload()]); }, "바꿨어요. 자동 설정을 누른 뒤 다시 켜 주세요."); };
  const starter = (id: "node" | "python") => run(`st${id}`, async () => { await api(`/api/servers/${s.id}/discord-bot`, { body: { starter: id } }); await again(); }, "시작 코드를 넣었어요.");

  return (
    <div className="space-y-4">
      {/* 봇 */}
      <section className={cx(card, "flex flex-wrap items-center gap-4 p-5")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {x.bot ? <img src={x.bot.avatar} alt="" className="h-14 w-14 rounded-2xl" /> : <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white/[0.06] text-muted"><Mark d={MARK.bot} /></span>}
        <div className="min-w-0 flex-1 basis-40">
          <div className="truncate text-xl font-extrabold">{x.bot?.username ?? (x.error ? "봇 토큰을 확인해 주세요" : "연결된 봇이 없어요")}</div>
          <div className="mt-0.5 text-sm text-muted">{x.bot ? `디스코드 서버 ${x.guilds ?? 0}${x.guildsMore ? "+" : ""}곳` : x.error ?? "봇 토큰을 넣으면 연결돼요."}</div>
        </div>
        {x.crashes7d > 0 && <button onClick={() => go("bot", "errors")} className="text-sm font-semibold text-warn hover:underline">7일 동안 {x.crashes7d}번 멈췄어요</button>}
        {!x.connected ? <button onClick={() => setWin("token")} className={primary}>토큰 연결</button>
          : <button disabled={busy === "clear"} onClick={async () => { if (await ask.confirm("봇 토큰 연결을 끊을까요? 봇이 로그인하지 못하게 돼요.")) void run("clear", async () => { await api(`/api/servers/${s.id}/discord-bot`, { body: { clear: true } }); await again(); }, "연결을 끊었어요."); }} className={ghost}>연결 끊기</button>}
      </section>

      {/* 자동 인식 */}
      {!s.permissions["files.read"] ? null : !d ? <Loading error={scan.error} /> : d.empty ? (
        <section className={cx(card, "p-6")}>
          <h3 className="text-lg font-bold">봇 코드가 아직 없어요</h3>
          <p className="mt-1 text-sm text-muted">{s.permissions.ai && s.aiReady ? "코드가 없어도 AI에게 말하면 만들어 드려요." : "코드를 올리면 언어와 패키지, 환경변수를 자동으로 찾아요."}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {s.permissions.ai && s.aiReady && <button onClick={() => window.dispatchEvent(new CustomEvent("aude:askai", { detail: "봇을 처음부터 만들어줘" }))} className={primary}>AI로 만들기</button>}
            <button onClick={() => go("files")} className={s.permissions.ai && s.aiReady ? ghost : primary}>파일 올리기</button>
            {s.permissions.deploy && <button onClick={() => go("deploy", "deploy")} className={ghost}>GitHub에서 가져오기</button>}
            {w && d.current !== "java" && d.current !== "rust" && <button disabled={!!busy} onClick={() => void starter(d.current === "python" ? "python" : "node")} className={ghost}>{busy?.startsWith("st") ? "넣는 중…" : `${d.current === "python" ? "discord.py" : "discord.js"} 시작 코드 넣기`}</button>}
          </div>
        </section>
      ) : (
        <section className={cx(card, "overflow-hidden")}>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div className="font-bold">{todo ? `${todo}가지를 확인해 주세요` : "실행할 준비가 됐어요"}</div>
            <div className="flex gap-2">
              <button disabled={!!busy} onClick={() => void run("scan", again)} className={ghost}>{busy === "scan" ? "찾는 중…" : "다시 찾기"}</button>
              {auto && <button disabled={!!busy} onClick={() => void setup()} className={cx(primary, "!py-2")}>{busy === "auto" ? "설정하는 중…" : "자동 설정"}</button>}
            </div>
          </div>
          {res && (res.done.length > 0 || res.left.length > 0) && (
            <div className="space-y-1.5 border-b border-line bg-accent/[0.06] px-5 py-4 text-sm">
              {res.done.map((t) => <div key={t} className="flex gap-2"><b className="text-ok">✓</b>{t}</div>)}
              {res.left.map((t) => <div key={t} className="flex gap-2 text-white/80"><b className="text-warn">!</b>{t}</div>)}
              {res.done.length > 0 && <div className="pt-1 text-muted">봇을 다시 켜면 적용돼요.</div>}
            </div>
          )}
          <Step mark="code" ok={!wrongLang} title="언어" value={NAME[d.lang!]} note={wrongLang ? `지금은 ${NAME[d.current!]} 용으로 만들어져 있어요.` : undefined}
            action={wrongLang && d.canSwitch && s.permissions.startup ? <button disabled={!!busy} onClick={() => void swap()} className={ghost}>{busy === "swap" ? "바꾸는 중…" : `${NAME[d.lang!]} 로 바꾸기`}</button> : undefined} />
          <Step mark="play" ok={!!d.entry && !wrongEntry} title="시작 파일" value={d.entry ?? "찾지 못했어요"} mono note={wrongEntry ? `지금은 ${d.startup!.value || "빈 값"} 을(를) 켜도록 되어 있어요.` : undefined} />
          {d.lang !== "java" && <Step mark="box" ok={!miss.length} title="패키지" value={d.packages.have.length ? `${d.packages.have.slice(0, 3).join(", ")}${d.packages.have.length > 3 ? ` 외 ${d.packages.have.length - 3}개` : ""}` : "아직 없어요"} note={miss.length ? `${miss.join(", ")} 이(가) 빠졌어요.` : undefined}
            action={<button onClick={() => setWin("packages")} className={ghost}>보기</button>} />}
          <Step mark="key" ok={!empty.length} title="환경변수" value={d.env.length ? `${d.env.length}개 중 ${filled}개 입력됨` : "쓰지 않아요"} note={empty.length ? `${empty.map((e) => e.name).join(", ")} 값이 비어 있어요.` : undefined}
            action={d.env.length > 0 ? <button onClick={() => go("bot", "env")} className={ghost}>{empty.length ? "값 넣기" : "보기"}</button> : undefined} />
        </section>
      )}

      <TokenModal s={s} open={win === "token"} onClose={() => setWin(null)} done={() => void again()} />
      <Modal open={win === "packages"} onClose={() => setWin(null)} title="패키지">
        {d && <div className="space-y-5 text-sm">
          <Chips title={d.packages.file ?? "설치하는 패키지"} list={d.packages.have} empty="아직 없어요." />
          {miss.length > 0 && <Chips title="코드에서 쓰는데 빠진 패키지" list={miss} tone="warn" />}
          {d.packages.unknown.length > 0 && <Chips title="이름을 확인해야 하는 패키지" list={d.packages.unknown} />}
          {miss.length > 0 && w && !wrongLang && <button disabled={!!busy} onClick={() => { setWin(null); void setup(); }} className={cx(primary, "w-full")}>빠진 패키지 추가</button>}
        </div>}
      </Modal>
    </div>
  );
}

const MARK = {
  code: "m8 8-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12", play: "M8 5v14l11-7z", box: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  key: "M7.5 16a4 4 0 1 1 3.8-5.2H21v3h-2v2h-2.5v-2h-5.2A4 4 0 0 1 7.5 16z", bot: "M8 9h8a3 3 0 0 1 3 3v5H5v-5a3 3 0 0 1 3-3zM12 5v4M9 13h.01M15 13h.01",
};
const Mark = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;

/** 자동 인식 한 줄: 그림 · 이름과 값 · 확인할 것 · 버튼 */
function Step({ mark, ok, title, value, note, action, mono }: { mark: keyof typeof MARK; ok: boolean; title: string; value: string; note?: string; action?: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-center gap-3 border-b border-line/60 px-4 py-3.5 last:border-0 sm:gap-4 sm:px-5">
      <span className={cx("relative grid h-10 w-10 shrink-0 place-items-center rounded-xl", ok ? "bg-white/[0.06] text-white/80" : "bg-warn/15 text-warn")}><Mark d={MARK[mark]} />
        <i className={cx("absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-[#0b0d12]", ok ? "bg-ok" : "bg-warn")} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted">{title}</div>
        <div className={cx("truncate font-bold", mono && "font-mono text-sm")}>{value}</div>
        {note && <div className="mt-0.5 break-words text-xs text-warn">{note}</div>}
      </div>
      {action}
    </div>
  );
}
function Chips({ title, list, tone, empty }: { title: string; list: string[]; tone?: "warn"; empty?: string }) {
  return <div><div className="mb-2 text-muted">{title}</div><div className="flex flex-wrap gap-2">{list.length ? list.map((x) => <span key={x} className={cx("rounded-lg px-2.5 py-1 font-mono text-xs", tone ? "bg-warn/15 text-warn" : "bg-white/[0.07]")}>{x}</span>) : <span className="text-muted">{empty}</span>}</div></div>;
}

function TokenModal({ s, open, onClose, done }: { s: TabProps["s"]; open: boolean; onClose: () => void; done: () => void }) {
  const { busy, run } = useAction();
  const [token, setToken] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="봇 토큰 연결">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (token.trim()) void run("tok", async () => { const r = await api<{ username: string }>(`/api/servers/${s.id}/discord-bot`, { body: { token } }); setToken(""); onClose(); done(); toast.ok(`${r.username} 봇을 연결했어요.`); }); }}>
        <p className="text-sm text-muted"><a href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer" className="font-semibold text-accent hover:underline">디스코드 개발자 포털</a>에서 내 앱의 Bot 메뉴를 열고 Reset Token 을 누르면 받을 수 있어요.</p>
        <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="봇 토큰" autoComplete="off" className={cx(field, "w-full font-mono")} />
        <button disabled={!token.trim() || busy === "tok"} className={cx(primary, "w-full !py-3")}>{busy === "tok" ? "확인하는 중…" : "연결하기"}</button>
      </form>
    </Modal>
  );
}

/* ───────── 환경변수 ───────── */
export function BotEnv(p: TabProps) {
  const scan = useApi<BotScan>(`/api/servers/${p.s.id}/bot`);
  if (!scan.data && !scan.error) return <Loading />;
  return <Env {...p} uses={scan.data?.env} />;
}

/* ───────── 오류 ───────── */
type Err = Trouble & { code: { n: number; text: string }[] | null };
export function BotErrors({ s }: TabProps) {
  const d = useApi<{ errors: Err[] }>(s.permissions["console.read"] ? `/api/servers/${s.id}/bot/errors` : null);
  const { busy, run } = useAction();
  const [ai, setAi] = useState<{ summary: string | null; fix: string | null } | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  const list = d.data.errors;
  const explain = () => run("ai", async () => { const r = await api<{ summary: string | null; fix: string | null }>(`/api/servers/${s.id}/ai/diagnose`, { method: "POST" }); setAi(r.summary ? r : { summary: "지금은 로그를 읽지 못했어요. 잠시 뒤 다시 해 주세요.", fix: null }); });
  const fix = (f: Fix) => {
    if (f.kind === "goto") return go(f.main, f.sub);
    if (f.kind === "ai") return void window.dispatchEvent(new CustomEvent("aude:askai", { detail: f.prompt }));
    if (f.kind === "power") void run("pw", () => api(`/api/servers/${s.id}/power`, { body: { action: f.action } }), "다시 켜는 중이에요.");
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold">{list.length ? `오류 ${list.length}개` : "오류가 없어요"}</h3>
        <div className="flex gap-2">
          <button disabled={!!busy} onClick={() => void run("re", d.reload)} className={ghost}>새로고침</button>
          {list.length > 0 && s.permissions.ai && <button disabled={!!busy} onClick={() => void explain()} className={cx(primary, "!py-2")}>{busy === "ai" ? "읽는 중…" : "AI 설명"}</button>}
        </div>
      </div>
      {ai && <div className="rounded-3xl border border-accent/40 bg-accent/[0.07] p-5"><div className="font-bold">{ai.summary}</div>{ai.fix && <div className="mt-2 whitespace-pre-line text-sm leading-6 text-white/80">{ai.fix}</div>}</div>}
      {list.length === 0 && <div className={cx(card, "p-8 text-center text-sm text-muted")}>마지막으로 켠 뒤에 난 오류를 여기에서 알려 드려요.</div>}
      {list.map((e) => (
        <section key={e.id} className={cx(card, "overflow-hidden")}>
          <div className="p-5">
            <h4 className={cx("break-words text-base font-bold", e.tone === "bad" ? "text-bad" : "text-warn")}>{e.title}</h4>
            <p className="mt-1.5 text-sm leading-6 text-white/80">{e.cause}</p>
          </div>
          {e.code && e.place && (
            <div className="border-y border-line bg-black/30 py-2">
              <div className="px-5 pb-2 text-xs text-muted"><span className="font-mono text-white/80">{e.place.file}</span> 파일의 {e.place.line}번째 줄</div>
              <div className="overflow-x-auto font-mono text-[13px] leading-6">
                {e.code.map((l) => <div key={l.n} className={cx("flex min-w-max", l.n === e.place!.line && "bg-bad/15")}><span className={cx("w-12 shrink-0 select-none pr-3 text-right", l.n === e.place!.line ? "text-bad" : "text-muted/60")}>{l.n}</span><code className="whitespace-pre pr-5">{l.text || " "}</code></div>)}
              </div>
            </div>
          )}
          <div className={cx("flex flex-wrap items-center gap-2 p-5", e.code && e.place ? "pt-4" : "pt-0")}>
            {e.fixes.filter((f) => f.kind !== "ai" || s.permissions.ai).map((f, i) => <button key={f.label} disabled={!!busy} onClick={() => fix(f)} className={i === 0 ? cx(primary, "!py-2") : ghost}>{f.label}</button>)}
            <details className="w-full text-xs text-muted"><summary className="cursor-pointer py-1">원래 로그</summary><div className="mt-1 break-all rounded-xl bg-black/30 p-3 font-mono">{e.line}</div></details>
          </div>
        </section>
      ))}
    </div>
  );
}

/* ───────── 초대 ───────── */
/** 초대 링크에 넣을 권한 (디스코드 권한 값) */
const PERMS: [string, bigint, boolean][] = [
  ["메시지 보내기", 2048n, true], ["메시지 기록 보기", 65536n, true], ["링크 미리보기", 16384n, true], ["파일 첨부", 32768n, false],
  ["반응 달기", 64n, true], ["메시지 관리", 8192n, false], ["멤버 내보내기", 2n, false], ["멤버 밴", 4n, false],
  ["역할 관리", 268435456n, false], ["음성 채널 연결", 1048576n, false], ["음성 채널 말하기", 2097152n, false], ["관리자 (모든 권한)", 8n, false],
];
export function BotInvite({ s }: TabProps) {
  const d = useApi<Info>(`/api/servers/${s.id}/discord-bot`);
  const [perm, setPerm] = useState(() => new Set(PERMS.filter(([, , on]) => on).map(([n]) => n)));
  const bits = useMemo(() => PERMS.filter(([n]) => perm.has(n)).reduce((a, [, v]) => a | v, 0n), [perm]);
  if (!d.data) return <Loading error={d.error} />;
  if (!d.data.appId) return <section className={cx(card, "p-6")}><p className="text-sm text-muted">봇 토큰을 연결하면 초대 링크를 만들 수 있어요.</p><button onClick={() => go("bot", "status")} className={cx(primary, "mt-4")}>토큰 연결하러 가기</button></section>;
  const invite = `https://discord.com/oauth2/authorize?client_id=${d.data.appId}&scope=bot+applications.commands&permissions=${bits.toString()}`;
  return (
    <section className={cx(card, "p-5 md:p-6")}>
      <h3 className="text-lg font-bold">봇에게 줄 권한</h3>
      <div className="mt-4 flex flex-wrap gap-2">
        {PERMS.map(([n]) => {
          const on = perm.has(n);
          return <button key={n} type="button" aria-pressed={on} onClick={() => setPerm((p) => { const q = new Set(p); if (on) q.delete(n); else q.add(n); return q; })}
            className={cx("rounded-full border px-4 py-2 text-sm font-semibold transition", on ? (n.startsWith("관리자") ? "border-warn bg-warn/15 text-warn" : "border-accent bg-accent/20") : "border-line text-muted hover:border-white/30")}>{n}</button>;
        })}
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <a href={invite} target="_blank" rel="noopener noreferrer" className="rounded-full bg-[#5865F2] px-6 py-3 text-sm font-bold text-white transition hover:-translate-y-px">디스코드 서버에 초대하기</a>
        <button type="button" onClick={() => void copyText(invite).then((ok) => (ok ? toast.ok("초대 링크를 복사했어요.") : toast.err(new Error("복사하지 못했어요."))))} className={cx(ghost, "!px-6 !py-3")}>링크 복사</button>
      </div>
    </section>
  );
}

/* ───────── 알림 ───────── */
export function BotAlerts({ s, reload }: TabProps) {
  const d = useApi<Info>(`/api/servers/${s.id}/discord-bot`);
  const hooks = useApi<{ webhooks: Hook[] }>(`/api/servers/${s.id}/webhooks`);
  const { busy, run } = useAction();
  const [url, setUrl] = useState("");
  if (!d.data) return <Loading error={d.error} />;
  const x = d.data, on = (hooks.data?.webhooks ?? []).filter((h) => /discord(app)?\.com\/api\/webhooks\//.test(h.url));
  return (
    <div className="space-y-4">
      <section className={cx(card, "p-5 md:p-6")}>
        <Toggle checked={x.autoRestart} label="봇이 멈추면 자동으로 다시 켜기" onChange={(v) => void run("ar", async () => { await api(`/api/servers/${s.id}`, { method: "PATCH", body: { autoRestartCrash: v } }); await Promise.all([d.reload(), reload()]); }, v ? "자동 재시작을 켰어요." : "자동 재시작을 껐어요.")} />
        <p className="mt-3 text-sm text-muted">{x.lastCrashAt ? `마지막으로 멈춘 때는 ${dt(x.lastCrashAt)}이에요.` : "아직 멈춘 적이 없어요."}</p>
      </section>
      <section className={cx(card, "p-5 md:p-6")}>
        <h3 className="text-lg font-bold">디스코드로 알림 받기</h3>
        <p className="mt-1 text-sm text-muted">봇이 멈추거나 다시 켜지면 채널로 알려 줘요.</p>
        {on.length > 0 ? on.map((h) => (
          <div key={h.id} className="mt-4 flex items-center gap-3 rounded-2xl bg-black/20 px-4 py-3 text-sm">
            <i className="h-2 w-2 rounded-full bg-ok" /><span className="flex-1">알림 채널이 연결돼 있어요.</span>
            <button disabled={busy === h.id} onClick={() => void run(h.id, async () => { await api(`/api/servers/${s.id}/webhooks/${h.id}`, { method: "DELETE" }); await hooks.reload(); }, "알림을 껐어요.")} className={ghost}>끄기</button>
          </div>
        )) : (
          <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run("hook", async () => { await api(`/api/servers/${s.id}/webhooks`, { body: { url: url.trim(), events: ["server.crashed", "server.auto_restarted"] } }); setUrl(""); await hooks.reload(); }, "알림 채널을 연결했어요."); }}>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="웹후크 주소 (채널 편집 › 연동 › 웹후크)" className={field} />
            <button disabled={!/^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\//.test(url.trim()) || busy === "hook"} className={primary}>연결</button>
          </form>
        )}
      </section>
    </div>
  );
}
