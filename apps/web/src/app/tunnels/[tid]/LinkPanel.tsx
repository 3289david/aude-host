"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Loading, useApi, useAction, Copy, cx, toast, ask } from "@/components/ui";
import { LinkConsole } from "../LinkConsole";
import { Power, Files, Backups, Plugins, World } from "./LinkTools";

type Kind = "http" | "java" | "bedrock" | "tcp" | "udp";
type T = { id: string; name: string; kind: Kind; localPort: number; subdomain: string | null; address: string; online: boolean; usable: boolean; blockedIps: string[] };
type Data = { plan: { id: "FREE" | "PRO"; name: string }; tunnels: T[] };
type Con = { connected: boolean; status?: { server: boolean; players: string[] | null; rcon: boolean; managed?: boolean } | null };
type Join = { ip: string; blocked: boolean; at: string };
type Tab = "console" | "files" | "backups" | "plugins" | "players" | "world" | "security" | "settings";

const card = "rounded-3xl border border-line bg-white/[0.02] p-6";
const small = "rounded-full border border-line px-3 py-1 text-xs font-semibold text-muted transition hover:border-white/40 hover:text-white disabled:opacity-40";

/** Aude Link 관리 패널: 서버 관리 화면처럼 (콘솔 · 플레이어 · 보안 · 설정) */
export function LinkPanel({ id }: { id: string }) {
  const q = useApi<Data>("/api/tunnels");
  const [con, setCon] = useState<Con | null>(null);
  const [tab, setTab] = useState<Tab>("console");
  useEffect(() => {
    let stop = false;
    const load = () => api<Con>(`/api/tunnels/${id}/console?after=999999999`).then((r) => { if (!stop) setCon(r); }).catch(() => undefined);
    void load(); const t = setInterval(load, 5000);
    return () => { stop = true; clearInterval(t); };
  }, [id]);

  if (!q.data) return <Loading error={q.error} />;
  const x = q.data.tunnels.find((t) => t.id === id);
  if (!x) return <div className={card}>찾을 수 없어요. <Link href="/tunnels" className="text-accent underline">Link 로 돌아가기</Link></div>;
  const pro = q.data.plan.id === "PRO";
  const game = x.kind === "java" || x.kind === "bedrock";

  // 상태 하나로: 열림 · 내 서버 꺼짐 · 프로그램 꺼짐
  const st = con?.status;
  const state = !con?.connected ? { label: "앱 꺼짐", dot: "bg-white/30" }
    : st?.server === false ? { label: "내 서버 꺼짐", dot: "bg-bad" }
    : { label: `열림${st?.players ? ` · ${st.players.length}명 접속` : ""}`, dot: "bg-ok animate-pulse" };

  const tabs: { id: Tab; label: string }[] = [
    { id: "console", label: "콘솔" },
    { id: "files", label: "파일" },
    { id: "backups", label: "백업" },
    ...(game ? [{ id: "plugins" as Tab, label: "플러그인" }, { id: "players" as Tab, label: "플레이어" }, { id: "world" as Tab, label: "월드" }] : []),
    { id: "security", label: "보안" },
    { id: "settings", label: "설정" },
  ];

  return (
    <div className="space-y-6">
      <header className="rounded-[2rem] border border-line bg-[radial-gradient(60%_140%_at_0%_0%,rgba(110,231,160,.16),transparent)] p-6 md:p-8">
        <Link href="/servers" className="text-sm text-muted transition hover:text-white">← 내 서버</Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 truncate text-3xl font-extrabold tracking-tight md:text-4xl">{x.name}</h1>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold"><i className={cx("h-2 w-2 rounded-full", state.dot)} />{state.label}</span>
          <span className="rounded-full bg-[#6ee7a0]/15 px-3 py-1 text-xs font-semibold text-[#6ee7a0]">Link</span>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-3 rounded-2xl border border-line bg-black/20 px-4 py-2.5">
            <span className="text-xs text-muted">주소</span><span className="font-mono text-sm font-bold">{x.address}</span><Copy text={x.address} />
          </div>
          {con?.connected && <Power id={x.id} on={!!st?.managed} />}
        </div>
      </header>

      <div className="flex gap-1 overflow-x-auto rounded-full border border-line bg-white/[0.03] p-1">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)} className={cx("flex-1 whitespace-nowrap rounded-full px-5 py-2.5 text-sm font-semibold transition", tab === t.id ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{t.label}</button>
        ))}
      </div>

      <div key={tab} className="sub-in">
        {tab === "console" && <LinkConsole id={x.id} java={game} />}
        {tab === "files" && <Files id={x.id} />}
        {tab === "backups" && <Backups id={x.id} />}
        {tab === "plugins" && <Plugins id={x.id} />}
        {tab === "world" && <World id={x.id} />}
        {tab === "players" && <Players id={x.id} players={st?.players ?? null} rcon={!!st?.rcon} connected={!!con?.connected} />}
        {tab === "security" && <Security t={x} pro={pro} reload={q.reload} />}
        {tab === "settings" && <Settings t={x} pro={pro} reload={q.reload} />}
      </div>
    </div>
  );
}

function Players({ id, players, rcon, connected }: { id: string; players: string[] | null; rcon: boolean; connected: boolean }) {
  const { busy, run } = useAction();
  const cmd = (c: string, msg: string) => run(c, () => api(`/api/tunnels/${id}/console`, { body: { command: c } }), msg);
  if (!connected) return <div className={card}><p className="py-8 text-center text-sm text-muted">Aude Link 앱을 켜면 보여요.</p></div>;
  if (!rcon) return <div className={card}><p className="py-8 text-center text-sm text-muted">앱에서 "웹에서 명령어 쓰기 켜기" 를 누르면 보여요.</p></div>;
  return (
    <section className={card}>
      <h2 className="mb-4 text-lg font-bold">접속 중 <span className="text-muted">{players?.length ?? 0}</span></h2>
      {!players?.length ? <p className="py-8 text-center text-sm text-muted">접속한 사람이 없어요.</p> : (
        <div className="divide-y divide-line">
          {players.map((p) => (
            <div key={p} className="flex items-center gap-3 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`https://mc-heads.net/avatar/${encodeURIComponent(p)}/32`} alt="" className="h-8 w-8 rounded-lg bg-white/5" />
              <span className="min-w-0 flex-1 truncate font-semibold">{p}</span>
              <button disabled={!!busy} onClick={() => void cmd(`op ${p}`, "OP 를 줬어요.")} className={small}>OP</button>
              <button disabled={!!busy} onClick={() => void cmd(`kick ${p}`, "추방했어요.")} className={small}>추방</button>
              <button disabled={!!busy} onClick={async () => { if (await ask.confirm(`${p} 를 밴할까요?`)) void cmd(`ban ${p}`, "밴했어요."); }} className={cx(small, "hover:border-bad/60 hover:text-bad")}>밴</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Security({ t, pro, reload }: { t: T; pro: boolean; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [joins, setJoins] = useState<Join[] | null>(null);
  useEffect(() => { if (pro) api<Join[]>(`/api/tunnels/${t.id}/joins`).then(setJoins).catch(() => setJoins([])); }, [t.id, pro]);
  if (!pro) return <div className={card}><p className="py-8 text-center text-sm text-muted">접속 기록 · 차단 · DDoS 보호는 프로에서 쓸 수 있어요. <Link href="/tunnels" className="text-accent underline">프로 보기</Link></p></div>;
  const setBlocked = (ips: string[], msg: string) => run("block", async () => {
    await api(`/api/tunnels/${t.id}`, { method: "PATCH", body: { blockedIps: ips } }); await reload();
    setJoins(await api<Join[]>(`/api/tunnels/${t.id}/joins`));
  }, msg);
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className={card}>
        <h2 className="mb-3 text-lg font-bold">최근 접속</h2>
        {!joins ? <p className="text-sm text-muted">불러오는 중</p> : joins.length === 0 ? <p className="py-6 text-center text-sm text-muted">아직 없어요.</p> : (
          <div className="max-h-96 divide-y divide-line overflow-y-auto">
            {joins.map((j, i) => (
              <div key={i} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-28 shrink-0 text-xs text-muted">{new Date(j.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                <span className={cx("min-w-0 flex-1 truncate font-mono", j.blocked && "text-bad line-through")}>{j.ip}</span>
                {!t.blockedIps.includes(j.ip) && <button disabled={!!busy} onClick={() => void setBlocked([...t.blockedIps, j.ip], "막았어요.")} className={cx(small, "hover:border-bad/60 hover:text-bad")}>막기</button>}
              </div>
            ))}
          </div>
        )}
      </section>
      <section className={card}>
        <div className="mb-3 flex items-center gap-2"><h2 className="flex-1 text-lg font-bold">막은 사람 <span className="text-muted">{t.blockedIps.length}</span></h2>
          <button onClick={async () => { const v = await ask.prompt("막을 IP", "", { placeholder: "203.0.113.7", ok: "막기" }); if (v?.trim()) void setBlocked([...t.blockedIps, v.trim()], "막았어요."); }} className={small}>IP 막기</button></div>
        {t.blockedIps.length === 0 ? <p className="py-6 text-center text-sm text-muted">없어요.</p> : (
          <div className="divide-y divide-line">
            {t.blockedIps.map((ip) => (
              <div key={ip} className="flex items-center gap-3 py-2 text-sm"><span className="min-w-0 flex-1 truncate font-mono">{ip}</span>
                <button disabled={!!busy} onClick={() => void setBlocked(t.blockedIps.filter((y) => y !== ip), "풀었어요.")} className={small}>풀기</button></div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Settings({ t, pro, reload }: { t: T; pro: boolean; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const router = useRouter();
  const [port, setPort] = useState(String(t.localPort));
  const [key, setKey] = useState<string | null>(null);
  const row = "flex flex-wrap items-center gap-3 border-b border-line py-4 last:border-0";
  return (
    <section className={card}>
      <div className={row}>
        <div className="min-w-0 flex-1"><div className="font-semibold">보낼 포트</div><div className="text-xs text-muted">이 PC 에서 열 프로그램의 포트</div></div>
        <input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} className="w-28 rounded-full border border-line bg-white/[0.03] px-4 py-2 text-sm outline-none focus:border-accent" />
        <button disabled={!!busy || Number(port) === t.localPort || !Number(port)} onClick={() => void run("port", async () => { await api(`/api/tunnels/${t.id}`, { method: "PATCH", body: { localPort: Number(port) } }); await reload(); }, "바꿨어요.")} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a] disabled:opacity-40">저장</button>
      </div>
      {(t.kind === "java" || t.kind === "http") && (
        <div className={row}>
          <div className="min-w-0 flex-1"><div className="font-semibold">주소 이름</div><div className="text-xs text-muted">{t.subdomain ?? "-"}</div></div>
          <button disabled={!pro || !!busy} onClick={() => void run("sub", async () => { const v = await ask.prompt("주소 이름", t.subdomain?.split(".")[0] ?? "", { placeholder: "myworld", ok: "바꾸기" }); if (!v?.trim()) return; await api(`/api/tunnels/${t.id}`, { method: "PATCH", body: { subdomain: v.trim().toLowerCase() } }); await reload(); }, "바꿨어요.")} className={small}>{pro ? "바꾸기" : "프로"}</button>
        </div>
      )}
      <div className={row}>
        <div className="min-w-0 flex-1"><div className="font-semibold">키</div>{key ? <div className="mt-1 flex items-center gap-2 font-mono text-xs"><span className="truncate">{key}</span><Copy text={key} /></div> : <div className="text-xs text-muted">잃어버렸으면 새로 만들어요</div>}</div>
        <button disabled={!!busy} onClick={() => void run("key", async () => { if (!(await ask.confirm("새 키를 만들까요? 앱에 새 키를 넣어야 해요."))) return; setKey((await api<{ token: string }>(`/api/tunnels/${t.id}/token`, { method: "POST" })).token); })} className={small}>새 키</button>
      </div>
      <div className={row}>
        <div className="min-w-0 flex-1"><div className="font-semibold text-bad">지우기</div><div className="text-xs text-muted">주소도 함께 사라져요</div></div>
        <button disabled={!!busy} onClick={() => void run("del", async () => { if (!(await ask.confirm(`${t.name} 을(를) 지울까요?`))) return; await api(`/api/tunnels/${t.id}`, { method: "DELETE" }); toast.ok("지웠어요."); router.push("/servers"); })} className={cx(small, "border-bad/40 text-bad hover:border-bad")}>지우기</button>
      </div>
    </section>
  );
}
