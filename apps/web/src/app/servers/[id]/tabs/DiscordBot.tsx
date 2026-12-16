"use client";
import { copyText } from "@/lib/copy";
import { useMemo, useState } from "react";
import { api, dt } from "@/lib/api";
import { Card, Loading, Toggle, useApi, useAction, cx, toast, ask } from "@/components/ui";
import type { TabProps } from "../types";

type Info = {
  connected: boolean; error?: string; state: string; running: boolean; lastCrashAt: string | null; crashes7d: number; autoRestart: boolean;
  bot?: { id: string; username: string; avatar: string }; appId?: string; guilds?: number; guildsMore?: boolean;
};
type Hook = { id: string; url: string; events: string[] };

/** 초대 링크에 넣을 권한 (디스코드 권한 값) */
const PERMS: [string, bigint, boolean][] = [
  ["메시지 보내기", 2048n, true], ["메시지 기록 보기", 65536n, true], ["링크 미리보기", 16384n, true], ["파일 첨부", 32768n, false],
  ["반응 달기", 64n, true], ["메시지 관리", 8192n, false], ["멤버 내보내기", 2n, false], ["멤버 밴", 4n, false],
  ["역할 관리", 268435456n, false], ["음성 채널 연결", 1048576n, false], ["음성 채널 말하기", 2097152n, false], ["관리자 (모든 권한)", 8n, false],
];
const ALERT_EVENTS = ["server.crashed", "server.auto_restarted"];
const box = "rounded-3xl border border-line bg-white/[0.02] p-6";
const btn = "rounded-full px-5 py-2.5 text-sm font-bold transition hover:-translate-y-px disabled:opacity-40";

/** 서버 › 봇 관리: 디스코드 봇 전용 기능 5가지 */
export function DiscordBot({ s, reload }: TabProps) {
  const d = useApi<Info>(`/api/servers/${s.id}/discord-bot`);
  const hooks = useApi<{ webhooks: Hook[] }>(`/api/servers/${s.id}/webhooks`);
  const { busy, run } = useAction();
  const [token, setToken] = useState("");
  const [hookUrl, setHookUrl] = useState("");
  const [perm, setPerm] = useState(() => new Set(PERMS.filter(([, , on]) => on).map(([n]) => n)));
  const bits = useMemo(() => PERMS.filter(([n]) => perm.has(n)).reduce((a, [, v]) => a | v, 0n), [perm]);
  if (!d.data) return <Loading error={d.error} />;
  const x = d.data;
  const invite = x.appId ? `https://discord.com/oauth2/authorize?client_id=${x.appId}&scope=bot+applications.commands&permissions=${bits.toString()}` : null;
  const alertHooks = (hooks.data?.webhooks ?? []).filter((h) => /discord(app)?\.com\/api\/webhooks\//.test(h.url));
  const lang = s.egg?.variant === "python" ? "python" : s.egg?.variant === "nodejs" ? "node" : null;

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* 1. 토큰 연결 */}
      <section className={cx(box, "lg:col-span-2")}>
        <h2 className="text-lg font-bold">봇 연결</h2>
        {x.connected && x.bot ? (
          <div className="mt-4 flex flex-wrap items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" decoding="async" src={x.bot.avatar} alt="" className="h-14 w-14 rounded-full" />
            <div className="min-w-0 flex-1">
              <div className="text-xl font-extrabold">{x.bot.username}</div>
              <div className="text-sm text-muted">토큰이 연결돼 있어요 · 봇 코드에서 DISCORD_TOKEN 으로 읽어요</div>
            </div>
            <button disabled={busy === "clear"} onClick={async () => { if (await ask.confirm("봇 토큰 연결을 끊을까요? 봇이 로그인하지 못하게 돼요.")) void run("clear", async () => { await api(`/api/servers/${s.id}/discord-bot`, { body: { clear: true } }); await d.reload(); }, "연결을 끊었어요."); }}
              className={cx(btn, "border border-line font-semibold text-muted hover:text-white")}>연결 끊기</button>
          </div>
        ) : (
          <>
            {x.error && <p className="mt-2 text-sm text-bad">{x.error}</p>}
            <p className="mt-2 text-sm text-muted">디스코드 개발자 포털 › 내 앱 › Bot › <b>Reset Token</b> 으로 받은 토큰을 붙여 넣으세요.</p>
            <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (token.trim()) void run("tok", async () => { const r = await api<{ username: string }>(`/api/servers/${s.id}/discord-bot`, { body: { token } }); setToken(""); await d.reload(); toast.ok(`${r.username} 봇을 연결했어요.`); }); }}>
              <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="봇 토큰" autoComplete="off"
                className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 font-mono text-sm outline-none focus:border-accent" />
              <button disabled={!token.trim() || busy === "tok"} className={cx(btn, "bg-white text-[#05060a]")}>{busy === "tok" ? "확인 중…" : "연결하기"}</button>
            </form>
            <a href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-xs text-accent hover:underline">디스코드 개발자 포털 열기 ↗</a>
          </>
        )}
      </section>

      {/* 3. 상태 */}
      <section className={box}>
        <h2 className="text-lg font-bold">봇 상태</h2>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Stat label="지금" value={<span className={cx("flex items-center gap-2", x.running ? "text-ok" : "text-muted")}><i className={cx("h-2.5 w-2.5 rounded-full", x.running ? "animate-pulse bg-ok" : "bg-white/30")} />{x.running ? "켜져 있어요" : "꺼져 있어요"}</span>} />
          <Stat label="들어가 있는 서버" value={x.connected ? `${x.guilds ?? 0}${x.guildsMore ? "+" : ""}개` : "-"} />
          <Stat label="최근 7일 멈춤" value={`${x.crashes7d}번`} tone={x.crashes7d > 0 ? "warn" : undefined} />
          <Stat label="마지막으로 멈춘 때" value={x.lastCrashAt ? dt(x.lastCrashAt) : "없어요"} />
        </div>
        <button onClick={() => void d.reload()} className="mt-4 text-xs text-muted hover:text-white">새로고침</button>
      </section>

      {/* 4. 자동 재시작 + 알림 */}
      <section className={box}>
        <h2 className="text-lg font-bold">멈추면 자동으로</h2>
        <div className="mt-4">
          <Toggle checked={x.autoRestart} label="봇이 멈추면 바로 다시 켜기" onChange={(v) => void run("ar", async () => { await api(`/api/servers/${s.id}`, { method: "PATCH", body: { autoRestartCrash: v } }); await Promise.all([d.reload(), reload()]); }, v ? "자동 재시작을 켰어요." : "자동 재시작을 껐어요.")} />
        </div>
        <p className="mt-5 text-sm font-semibold">디스코드로 알림 받기</p>
        <p className="mt-1 text-xs text-muted">알림 받을 채널 › 채널 편집 › 연동 › 웹후크 만들기 › URL 복사</p>
        {alertHooks.length > 0 ? (
          <div className="mt-3 space-y-2">
            {alertHooks.map((h) => (
              <div key={h.id} className="flex items-center gap-3 rounded-2xl bg-black/20 px-4 py-2.5 text-sm">
                <span className="text-ok">●</span><span className="min-w-0 flex-1 truncate text-muted">알림 채널 연결됨</span>
                <button onClick={() => void run(h.id, async () => { await api(`/api/servers/${s.id}/webhooks/${h.id}`, { method: "DELETE" }); await hooks.reload(); }, "알림을 껐어요.")} className="text-xs text-muted hover:text-bad">끄기</button>
              </div>
            ))}
          </div>
        ) : (
          <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run("hook", async () => { await api(`/api/servers/${s.id}/webhooks`, { body: { url: hookUrl.trim(), events: ALERT_EVENTS } }); setHookUrl(""); await hooks.reload(); }, "알림 채널을 연결했어요."); }}>
            <input value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} placeholder="https://discord.com/api/webhooks/..."
              className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 text-sm outline-none focus:border-accent" />
            <button disabled={!/^https:\/\/(\w+\.)?discord(app)?\.com\/api\/webhooks\//.test(hookUrl.trim()) || busy === "hook"} className={cx(btn, "bg-white text-[#05060a]")}>연결</button>
          </form>
        )}
      </section>

      {/* 2. 초대 링크 */}
      <section className={box}>
        <h2 className="text-lg font-bold">초대 링크 만들기</h2>
        {!invite ? <p className="mt-3 text-sm text-muted">봇을 먼저 연결하면 만들 수 있어요.</p> : (
          <>
            <p className="mt-2 text-sm text-muted">봇에게 줄 권한을 고르세요.</p>
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {PERMS.map(([n]) => (
                <label key={n} className={cx("flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition", perm.has(n) ? "border-accent/60 bg-accent/10" : "border-line hover:border-white/30", n.startsWith("관리자") && perm.has(n) && "border-warn/60 bg-warn/10")}>
                  <input type="checkbox" className="accent-[var(--color-accent)]" checked={perm.has(n)} onChange={() => setPerm((p) => { const q = new Set(p); if (q.has(n)) q.delete(n); else q.add(n); return q; })} />{n}
                </label>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href={invite} target="_blank" rel="noopener noreferrer" className={cx(btn, "bg-[#5865F2] text-white")}>내 서버에 초대하기 ↗</a>
              <button type="button" onClick={() => { void copyText(invite).then((ok) => (ok ? toast.ok("초대 링크를 복사했어요.") : toast.err("복사하지 못했어요."))); }} className={cx(btn, "border border-line font-semibold")}>링크 복사</button>
            </div>
          </>
        )}
      </section>

      {/* 5. 시작 템플릿 */}
      <section className={box}>
        <h2 className="text-lg font-bold">시작 템플릿</h2>
        <p className="mt-2 text-sm text-muted">바로 돌아가는 봇을 한 번에 넣어 줘요. /안녕 · /핑 명령어가 들어 있어요.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {([["node", "discord.js", "Node.js · index.js"], ["python", "discord.py", "Python · app.py"]] as const).map(([id, t, sub]) => (
            <button key={id} disabled={busy === `st${id}`} onClick={async () => { if (await ask.confirm(`${t} 시작 템플릿을 넣을까요? 같은 이름의 파일이 있으면 멈춰요.`)) void run(`st${id}`, async () => { const r = await api<{ files: string[] }>(`/api/servers/${s.id}/discord-bot`, { body: { starter: id } }); toast.ok(`${r.files.join(", ")} 를 넣었어요. 서버를 다시 켜 주세요.`); }); }}
              className={cx("rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 disabled:opacity-40", lang === id ? "border-accent/60 bg-accent/10" : "border-line hover:border-white/30")}>
              <div className="font-bold">{t}{lang === id && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[10px] text-white">이 서버에 맞아요</span>}</div>
              <div className="mt-0.5 text-xs text-muted">{sub}</div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "warn" }) {
  return (
    <div className="rounded-2xl bg-black/20 px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={cx("mt-1 font-bold", tone === "warn" && "text-warn")}>{value}</div>
    </div>
  );
}
