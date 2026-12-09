"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, dt } from "@/lib/api";
import { Loading, useApi, useAction, Badge, Toggle, cx, ask } from "@/components/ui";

const input = "w-full min-w-0 rounded-2xl border border-line bg-white/[0.03] px-4 py-2.5 text-sm outline-none focus:border-accent";
const white = "rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40";
const TABS = [["email", "이메일 주소"], ["monitor", "가동 감시"], ["link", "짧은 링크"], ["mc", "마크 아이콘 · MOTD"]] as const;
type Tab = (typeof TABS)[number][0];

export function FreeTools() {
  const sp = useSearchParams();
  const [tab, setTab] = useState<Tab>("email");
  useEffect(() => { const x = sp.get("t"); if (TABS.some(([k]) => k === x)) setTab(x as Tab); }, [sp]);
  const go = (k: Tab) => { setTab(k); history.replaceState(null, "", `?t=${k}`); };
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold">무료 도구</h1>
        <p className="mt-1 text-muted">서버 말고도 무료로 쓸 수 있는 것들이에요. 휴대폰 인증을 한 회원이면 누구나.</p>
      </div>
      <div className="no-bar flex gap-1.5 overflow-x-auto">
        {TABS.map(([k, l]) => <button key={k} onClick={() => go(k)} className={cx("shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition", tab === k ? "border-accent bg-accent/20 text-white" : "border-line text-muted hover:text-white")}>{l}</button>)}
      </div>
      {tab === "email" && <Email />}
      {tab === "monitor" && <Monitors />}
      {tab === "link" && <Links />}
      {tab === "mc" && <McTools />}
    </div>
  );
}

function Intro({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-3xl border border-accent/30 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(139,92,246,.2),transparent)] p-6"><h2 className="text-xl font-extrabold">{title}</h2><div className="mt-1 text-sm text-white/75">{children}</div></section>;
}

// ── 이메일 주소 ──
type EmailD = { list: { id: string; address: string; destination: string; status: string; createdAt: string }[]; bases: string[]; limit: number; ready: boolean };
function Email() {
  const q = useApi<EmailD>("/api/tools/email");
  const { busy, run } = useAction();
  const [local, setLocal] = useState(""); const [base, setBase] = useState(""); const [dest, setDest] = useState(""); const [note, setNote] = useState("");
  if (!q.data) return <Loading error={q.error} />;
  const d = q.data; const b = base || d.bases[0] || "";
  const add = () => run("add", async () => {
    const r = await api<{ verified: boolean }>("/api/tools/email", { body: { local, base: b, destination: dest } });
    setLocal(""); await q.reload();
    setNote(r.verified ? "" : `${dest} 로 Cloudflare 확인 메일이 갔어요. 메일의 버튼을 누른 뒤 '확인했어요'를 눌러 주세요. (스팸함도 봐 주세요)`);
  }, "만들었어요.");
  return (
    <div className="space-y-4">
      <Intro title={`나만의 이메일 주소 @${b}`}>이름@{b} 로 온 메일을 내 메일(Gmail 등)로 넘겨 드려요. 서버 문의용 주소로 쓰기 좋아요. 받기만 되고, 이 주소로 보내기는 안 돼요. {d.limit}개까지.</Intro>
      {note && <p className="rounded-2xl bg-accent/10 px-4 py-3 text-sm">{note}</p>}
      {!d.ready && <p className="rounded-2xl bg-warn/10 px-4 py-3 text-sm text-warn">지금은 준비 중이에요. 곧 열려요.</p>}
      {d.list.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/[0.02] px-5 py-4">
          <div className="min-w-0 flex-1"><div className="truncate font-bold">{a.address}</div><div className="truncate text-sm text-muted">→ {a.destination}</div></div>
          {a.status === "ACTIVE" ? <Badge tone="ok">받는 중</Badge> : <><Badge tone="warn">메일 확인 대기</Badge><button disabled={!!busy} onClick={() => void run(a.id, async () => { const r = await api<{ active: boolean }>(`/api/tools/email/${a.id}`, { method: "POST" }); await q.reload(); if (!r.active) throw new Error("아직 확인 전이에요. 받은 메일함(스팸함도)을 봐 주세요."); }, "확인됐어요. 이제 메일을 받아요.")} className="text-sm font-semibold text-accent">확인했어요</button></>}
          <button disabled={!!busy} onClick={() => void (async () => { if (await ask.confirm(`${a.address} 를 지울까요?`)) await run(a.id, async () => { await api(`/api/tools/email/${a.id}`, { method: "DELETE" }); await q.reload(); }, "지웠어요."); })()} className="text-sm text-muted hover:text-bad">지우기</button>
        </div>
      ))}
      {d.ready && d.list.length < d.limit && (
        <div className="space-y-2 rounded-3xl border border-line bg-white/[0.02] p-5">
          <div className="flex items-center gap-2">
            <input value={local} onChange={(e) => setLocal(e.target.value.toLowerCase())} placeholder="이름 (예: myserver)" className={input} />
            <span className="text-muted">@</span>
            <select value={b} onChange={(e) => setBase(e.target.value)} className={cx(input, "w-auto")}>{d.bases.map((x) => <option key={x}>{x}</option>)}</select>
          </div>
          <input value={dest} onChange={(e) => setDest(e.target.value)} type="email" placeholder="받을 내 메일 (예: me@gmail.com)" className={input} />
          <div className="flex justify-end"><button disabled={busy === "add" || local.length < 3 || !dest.includes("@")} onClick={() => void add()} className={white}>만들기</button></div>
        </div>
      )}
    </div>
  );
}

// ── 가동 감시 ──
type Mon = { id: string; name: string; kind: string; target: string; discordWebhook: string | null; emailAlert: boolean; state: string; lastLatencyMs: number | null; lastError: string | null; lastCheckedAt: string | null; lastChangeAt: string | null; daily: Record<string, [number, number]>; paused: boolean };
function uptime(daily: Mon["daily"]) {
  const [ok, all] = Object.values(daily).reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
  return all ? (ok / all) * 100 : null;
}
function Monitors() {
  const q = useApi<{ list: Mon[]; limit: number }>("/api/tools/monitors");
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: "", kind: "http" as "http" | "tcp", target: "", discordWebhook: "" });
  useEffect(() => { const i = setInterval(() => void q.reload(), 30_000); return () => clearInterval(i); }, [q]);
  if (!q.data) return <Loading error={q.error} />;
  const d = q.data;
  const add = () => run("add", async () => { await api("/api/tools/monitors", { body: { ...f, discordWebhook: f.discordWebhook || null } }); setF({ name: "", kind: f.kind, target: "", discordWebhook: "" }); await q.reload(); }, "감시를 시작했어요.");
  const patch = (m: Mon, b: Record<string, unknown>, msg: string) => run(m.id, async () => { await api(`/api/tools/monitors/${m.id}`, { method: "PATCH", body: b }); await q.reload(); }, msg);
  return (
    <div className="space-y-4">
      <Intro title="내 사이트 · 서버 가동 감시">우리에게 없는 사이트나 서버도 괜찮아요. 1분마다 확인해서 멈추면 디스코드 · 메일로 바로 알려 드려요. {d.limit}개까지.</Intro>
      {d.list.map((m) => {
        const up = uptime(m.daily);
        const days = Object.entries(m.daily).sort(([a], [b]) => a.localeCompare(b)).slice(-30);
        return (
          <div key={m.id} className="rounded-2xl border border-line bg-white/[0.02] p-5">
            <div className="flex flex-wrap items-center gap-3">
              <i className={cx("h-3 w-3 rounded-full", m.paused ? "bg-white/25" : m.state === "up" ? "bg-emerald-400" : m.state === "down" ? "bg-bad" : "bg-warn")} />
              <b className="min-w-0 flex-1 truncate">{m.name}</b>
              <span className="text-sm text-muted">{m.paused ? "멈춤" : m.state === "up" ? `정상 · ${m.lastLatencyMs}ms` : m.state === "down" ? "응답 없음" : "확인 중"}</span>
            </div>
            <div className="mt-1 truncate text-sm text-muted">{m.target}{m.lastError && m.state !== "up" ? ` · ${m.lastError}` : ""}</div>
            {days.length > 0 && <div className="mt-3 flex h-6 gap-[2px]">{days.map(([k, [a, b]]) => <div key={k} title={`${k} ${((a / b) * 100).toFixed(1)}%`} className={cx("flex-1 rounded-sm", a / b >= 0.99 ? "bg-ok" : a / b >= 0.9 ? "bg-warn" : "bg-bad")} />)}</div>}
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
              {up !== null && <span className="text-muted">가동률 <b className="text-white">{up.toFixed(2)}%</b></span>}
              {m.lastCheckedAt && <span className="text-muted">마지막 확인 {dt(m.lastCheckedAt)}</span>}
              <Toggle checked={m.emailAlert} onChange={(v) => void patch(m, { emailAlert: v }, v ? "메일 알림을 켰어요." : "메일 알림을 껐어요.")} label="메일 알림" />
              <button onClick={() => void (async () => { const h = await ask.prompt("디스코드 웹훅 주소 (비우면 끔)", m.discordWebhook ?? ""); if (h !== null) await patch(m, { discordWebhook: h || null }, "저장했어요."); })()} className="text-accent">{m.discordWebhook ? "디스코드 알림 켜짐" : "디스코드 알림 넣기"}</button>
              <button onClick={() => void patch(m, { paused: !m.paused }, m.paused ? "다시 감시해요." : "잠시 멈췄어요.")} className="text-muted hover:text-white">{m.paused ? "다시 시작" : "멈추기"}</button>
              <button disabled={busy === m.id} onClick={() => void (async () => { if (await ask.confirm(`${m.name} 감시를 지울까요?`)) await run(m.id, async () => { await api(`/api/tools/monitors/${m.id}`, { method: "DELETE" }); await q.reload(); }, "지웠어요."); })()} className="ml-auto text-muted hover:text-bad">지우기</button>
            </div>
          </div>
        );
      })}
      {d.list.length < d.limit && (
        <div className="space-y-2 rounded-3xl border border-line bg-white/[0.02] p-5">
          <div className="flex gap-2">
            {(["http", "tcp"] as const).map((k) => <button key={k} onClick={() => setF({ ...f, kind: k })} className={cx("rounded-full border px-4 py-1.5 text-sm", f.kind === k ? "border-accent bg-accent/20" : "border-line text-muted")}>{k === "http" ? "웹사이트" : "게임 · 서버 (주소:포트)"}</button>)}
          </div>
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={40} placeholder="이름 (예: 우리 마크 서버)" className={input} />
          <input value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} placeholder={f.kind === "http" ? "https://example.com" : "play.example.com:25565"} className={input} />
          <input value={f.discordWebhook} onChange={(e) => setF({ ...f, discordWebhook: e.target.value })} placeholder="디스코드 웹훅 (없어도 돼요, 메일로 알려 드려요)" className={input} />
          <div className="flex justify-end"><button disabled={busy === "add" || !f.name.trim() || !f.target.trim()} onClick={() => void add()} className={white}>감시 시작</button></div>
        </div>
      )}
    </div>
  );
}

// ── 짧은 링크 ──
type Lnk = { id: string; slug: string; target: string; clicks: number; disabled: boolean };
function Links() {
  const q = useApi<{ list: Lnk[]; limit: number; prefix: string }>("/api/tools/links");
  const { busy, run } = useAction();
  const [slug, setSlug] = useState(""); const [target, setTarget] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  if (!q.data) return <Loading error={q.error} />;
  const d = q.data;
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); setCopied(s); setTimeout(() => setCopied(null), 1500); } catch { /* 무시 */ } };
  return (
    <div className="space-y-4">
      <Intro title="짧은 링크">긴 디스코드 초대 · 사이트 주소를 {d.prefix}이름 처럼 짧게 만들어요. 몇 번 눌렸는지도 보여요. {d.limit}개까지.</Intro>
      {d.list.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white/[0.02] px-5 py-4">
          <div className="min-w-0 flex-1">
            <button onClick={() => void copy(d.prefix + l.slug)} className="block max-w-full truncate font-bold hover:text-accent">{d.prefix}{l.slug}</button>
            <div className="truncate text-sm text-muted">→ {l.target}</div>
          </div>
          {l.disabled && <Badge tone="bad">막힘</Badge>}
          <span className="text-sm text-muted">클릭 <b className="text-white">{l.clicks}</b></span>
          <span className={cx("text-xs", copied === d.prefix + l.slug ? "text-ok" : "hidden")}>복사했어요</span>
          <button onClick={() => void (async () => { const v = await ask.prompt("새 주소", l.target); if (v) await run(l.id, async () => { await api(`/api/tools/links/${l.id}`, { method: "PATCH", body: { target: v } }); await q.reload(); }, "바꿨어요."); })()} className="text-sm text-accent">주소 바꾸기</button>
          <button disabled={busy === l.id} onClick={() => void (async () => { if (await ask.confirm(`${l.slug} 링크를 지울까요?`)) await run(l.id, async () => { await api(`/api/tools/links/${l.id}`, { method: "DELETE" }); await q.reload(); }, "지웠어요."); })()} className="text-sm text-muted hover:text-bad">지우기</button>
        </div>
      ))}
      {d.list.length < d.limit && (
        <div className="space-y-2 rounded-3xl border border-line bg-white/[0.02] p-5">
          <div className="flex items-center gap-1 rounded-2xl border border-line bg-white/[0.03] pl-4 focus-within:border-accent">
            <span className="shrink-0 text-sm text-muted">{d.prefix}</span>
            <input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder="이름" className="min-w-0 flex-1 bg-transparent py-2.5 pr-4 text-sm outline-none" />
          </div>
          <input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="연결할 주소 (예: https://discord.gg/xxxx)" className={input} />
          <div className="flex justify-end"><button disabled={busy === "add" || slug.length < 3 || !target.trim()} onClick={() => void run("add", async () => { await api("/api/tools/links", { body: { slug, target } }); setSlug(""); setTarget(""); await q.reload(); }, "만들었어요.")} className={white}>만들기</button></div>
        </div>
      )}
    </div>
  );
}

// ── 마크 아이콘 · MOTD (서버 화면에 이미 있는 기능으로 안내) ──
function McTools() {
  const q = useApi<{ servers?: { id: string; name: string; category: string; owner: boolean }[] } | { id: string; name: string; category: string; owner: boolean }[]>("/api/servers");
  const list = (Array.isArray(q.data) ? q.data : q.data?.servers ?? []).filter((s) => s.category === "MINECRAFT");
  return (
    <div className="space-y-4">
      <Intro title="마크 서버 아이콘 · MOTD 만들기">서버 목록에 보이는 아이콘(64×64)과 색깔 있는 두 줄 소개를 화면에서 만들어 바로 넣어요. 아이콘은 그림을 올리거나, 설명만 쓰면 AI 가 그려 줘요.</Intro>
      {!q.data ? <Loading error={q.error} /> : list.length === 0 ? (
        <div className="rounded-2xl border border-line bg-white/[0.02] px-5 py-6 text-center text-muted">마크 서버가 아직 없어요. <Link href="/order?mode=free" className="text-accent underline">무료로 만들기</Link></div>
      ) : list.map((s) => (
        <Link key={s.id} href={`/servers/${s.id}?tab=world&sub=motd`} className="flex items-center justify-between rounded-2xl border border-line bg-white/[0.02] px-5 py-4 transition hover:border-accent/60"><b>{s.name}</b><span className="text-sm text-accent">아이콘 · MOTD 만들기 →</span></Link>
      ))}
    </div>
  );
}
