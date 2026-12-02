"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Loading, useApi, useAction, Copy, cx, toast, ask } from "@/components/ui";
import { LinkConsole } from "./LinkConsole";

type Kind = "http" | "java" | "bedrock" | "tcp" | "udp";
const KIND_LABEL: Record<Kind, string> = { http: "웹사이트", java: "자바", bedrock: "베드락", tcp: "TCP", udp: "UDP" };
type Plan = { id: "FREE" | "PRO"; name: string; priceKrw: number; players: number; speedKBps: number; kinds: Kind[]; customName: boolean; joinLog: boolean; ipBlock: boolean; features: string[] };
type T = { id: string; name: string; kind: Kind; localPort: number; publicPort: number; subdomain: string | null; address: string; online: boolean; usable: boolean; bytesTotal: number; blockedIps: string[] };
type Join = { ip: string; blocked: boolean; at: string };
type Data = {
  plan: Plan; viaHosting: boolean; proUntil: string | null; points: number; bases: string[]; tunnels: T[];
  plans: { FREE: Plan; PRO: Plan }; kinds: Record<Kind, { name: string; port: number }>; download: { windows: string | null };
};

const box = "rounded-3xl border border-line bg-white/[0.02] p-6";
const small = "rounded-full border border-line px-3 py-1 text-xs font-semibold text-muted transition hover:border-white/40 hover:text-white disabled:opacity-40";

/** Aude Link: 내 컴퓨터에서 돌리는 서버를 친구들이 들어올 수 있게 */
export function Tunnels() {
  const q = useApi<Data>("/api/tunnels");
  const { busy, run } = useAction();
  const [kind, setKind] = useState<Kind>("http");
  const [lport, setLport] = useState("");
  const [key, setKey] = useState<{ id: string; token: string } | null>(null);
  // 프로: 펼쳐 본 터널의 접속 기록
  const [open, setOpen] = useState<string | null>(null);
  const [joins, setJoins] = useState<Join[] | null>(null);
  // 웹 관리창 (모든 플랜)
  const [manage, setManage] = useState<string | null>(null);
  if (!q.data) return <div className="mx-auto max-w-6xl px-5 py-10"><Loading error={q.error} /></div>;
  const d = q.data;
  const pro = d.plan.id === "PRO";

  const create = () => run("create", async () => {
    const r = await api<{ tunnel: { id: string }; token: string }>("/api/tunnels", { body: { name: d.kinds[kind].name, kind, ...(Number(lport) ? { localPort: Number(lport) } : {}) } });
    setKey({ id: r.tunnel.id, token: r.token }); setLport(""); await q.reload();
  }, "만들었어요. 아래 키를 복사해 두세요.");
  const reset = (x: T) => run(`key:${x.id}`, async () => {
    if (!(await ask.confirm("새 키를 만들까요? 지금 연결된 프로그램은 새 키로 다시 연결해야 해요."))) return;
    const r = await api<{ token: string }>(`/api/tunnels/${x.id}/token`, { method: "POST" });
    setKey({ id: x.id, token: r.token });
  });
  const remove = (x: T) => run(`del:${x.id}`, async () => {
    if (!(await ask.confirm(`${x.name} 을(를) 지울까요? 주소도 함께 사라져요.`))) return;
    await api(`/api/tunnels/${x.id}`, { method: "DELETE" }); await q.reload();
  });
  const short = (x: T) => run(`sub:${x.id}`, async () => {
    const v = await ask.prompt("주소 이름", x.subdomain?.split(".")[0] ?? "", { placeholder: "myworld", ok: "바꾸기" });
    if (!v?.trim()) return;
    await api(`/api/tunnels/${x.id}`, { method: "PATCH", body: { subdomain: v.trim().toLowerCase() } }); await q.reload();
  }, "주소를 바꿨어요.");
  const toggleLog = async (x: T) => {
    if (open === x.id) { setOpen(null); return; }
    setOpen(x.id); setJoins(null);
    try { setJoins(await api<Join[]>(`/api/tunnels/${x.id}/joins`)); } catch (e) { toast.err(e); setOpen(null); }
  };
  const setBlocked = (x: T, ips: string[], msg: string) => run(`block:${x.id}`, async () => {
    await api(`/api/tunnels/${x.id}`, { method: "PATCH", body: { blockedIps: ips } }); await q.reload();
    if (open === x.id) setJoins(await api<Join[]>(`/api/tunnels/${x.id}/joins`));
  }, msg);
  const addBlock = async (x: T) => {
    const v = await ask.prompt("막을 IP", "", { placeholder: "예: 203.0.113.7", ok: "막기" });
    if (v?.trim()) void setBlocked(x, [...x.blockedIps, v.trim()], "막았어요. 30초 안에 적용돼요.");
  };
  const port = (x: T) => run(`port:${x.id}`, async () => {
    const v = await ask.prompt("내 서버 포트", String(x.localPort), { placeholder: String(d.kinds[x.kind].port), ok: "바꾸기" });
    if (v === null) return;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 65535) return toast.err(new Error("1 ~ 65535 사이 숫자를 넣어 주세요."));
    await api(`/api/tunnels/${x.id}`, { method: "PATCH", body: { localPort: n } }); await q.reload();
  }, "바꿨어요. 프로그램을 다시 켜면 적용돼요.");
  const buy = () => run("pro", async () => {
    if (!(await ask.confirm(`프로 30일을 ${d.plans.PRO.priceKrw.toLocaleString()}P 로 결제할까요? (지금 ${d.points.toLocaleString()}P)`))) return;
    await api("/api/tunnels/pro", { method: "POST" }); await q.reload();
  }, "프로가 됐어요.");

  return (
    <div>
      {/* 맨 위 */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="absolute inset-0 bg-[radial-gradient(55%_60%_at_50%_0%,rgba(139,107,255,.25),transparent)]" />
        <div className="relative mx-auto max-w-5xl px-5 py-14 text-center md:py-20">
          <h1 className="fp-h font-extrabold tracking-tight"><span className="text-grad">내 컴퓨터 서버를</span><br /><span className="text-grad-accent">친구들에게.</span></h1>
          <p className="fp-lead mx-auto mt-6 max-w-xl text-muted">Aude Link · 공유기 설정 없이 주소 하나로 열어요.</p>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-10">
        {/* 3단계 */}
        <section className="grid gap-3 md:grid-cols-3">
          {[
            ["01", "프로그램 받기", d.download.windows ? <a key="d" href={d.download.windows} download className="mt-3 inline-block rounded-full bg-white px-5 py-2 text-sm font-bold text-[#05060a]">Windows 용 받기</a> : <span key="d" className="mt-3 inline-block text-sm text-muted">곧 받을 수 있어요</span>],
            ["02", "키 붙여 넣기", <span key="k" className="mt-3 block text-sm text-muted">처음 실행할 때 아래에서 복사한 키를 붙여 넣으면 끝.</span>],
            ["03", "주소 알려주기", <span key="a" className="mt-3 block text-sm text-muted">게임을 켜 두면 친구들이 주소로 바로 들어와요.</span>],
          ].map(([n, t, x]) => (
            <div key={n as string} className={box}><div className="font-mono text-xs text-accent">{n}</div><div className="mt-2 text-lg font-bold">{t}</div>{x}</div>
          ))}
        </section>

        {/* 새 키 (한 번만 보여 줌) */}
        {key && (
          <section className="rounded-3xl border border-accent/50 bg-accent/[0.07] p-6">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1"><div className="font-bold">키</div><p className="text-xs text-muted">지금 한 번만 보여 드려요. 다른 사람에게 알려주지 마세요.</p></div>
              <button onClick={() => setKey(null)} className={small}>닫기</button>
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-2xl bg-black/40 px-4 py-3 font-mono text-sm"><span className="min-w-0 flex-1 truncate">{key.token}</span><Copy text={key.token} /></div>
          </section>
        )}

        {/* 내 터널 */}
        <section className={box}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="min-w-0 flex-1 text-lg font-bold">내 Link <span className="text-muted">{d.tunnels.length}</span></h2>
          </div>
          <div className="divide-y divide-line">
            {d.tunnels.length === 0 && <p className="py-8 text-center text-sm text-muted">아직 없어요. 아래에서 하나 만들어 보세요.</p>}
            {d.tunnels.map((x) => (
              <div key={x.id} className="py-4">
              <div className={cx("flex flex-wrap items-center gap-4", !x.usable && "opacity-50")}>
                <i className={cx("h-2.5 w-2.5 shrink-0 rounded-full", x.online ? "bg-ok" : "bg-white/20")} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{x.name} {x.name !== d.kinds[x.kind].name && <span className="text-xs font-normal text-muted">· {d.kinds[x.kind].name}</span>}</div>
                  <div className="mt-1 flex items-center gap-2"><span className="truncate font-mono text-sm text-white/85">{x.address}</span><Copy text={x.address} /></div>
                  <div className="mt-0.5 text-xs text-muted">{!x.usable ? "지금 플랜에서는 쓸 수 없어요" : x.online ? "연결됨" : "프로그램이 꺼져 있어요"} · 내 서버 포트 {x.localPort}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button onClick={() => setManage(manage === x.id ? null : x.id)} className={cx(small, "border-accent/50 text-white", manage === x.id && "bg-accent/20")}>관리</button>
                  {pro && (x.kind === "java" || x.kind === "http") && <button disabled={!!busy} onClick={() => void short(x)} className={small}>주소 이름</button>}
                  {pro && <button onClick={() => void toggleLog(x)} className={cx(small, open === x.id && "border-accent text-white")}>접속 기록 · 차단</button>}
                  <button disabled={!!busy} onClick={() => void port(x)} className={small}>포트</button>
                  <button disabled={!!busy} onClick={() => void reset(x)} className={small}>새 키</button>
                  <button disabled={!!busy} onClick={() => void remove(x)} className={cx(small, "hover:border-bad/60 hover:text-bad")}>지우기</button>
                </div>
              </div>
              {manage === x.id && <LinkConsole id={x.id} java={x.kind === "java"} />}
              {/* 프로: 접속 기록 · 차단 */}
              {open === x.id && (
                <div className="mt-4 grid gap-4 rounded-2xl border border-line bg-black/20 p-4 md:grid-cols-2">
                  <div>
                    <div className="mb-2 text-sm font-bold">최근 접속 <span className="font-normal text-muted">(7일)</span></div>
                    {!joins ? <p className="text-xs text-muted">불러오는 중</p> : joins.length === 0 ? <p className="text-xs text-muted">아직 아무도 안 들어왔어요.</p> : (
                      <div className="max-h-60 divide-y divide-line overflow-y-auto">
                        {joins.map((j, i) => (
                          <div key={i} className="flex items-center gap-3 py-1.5 text-xs">
                            <span className="w-24 shrink-0 text-muted">{new Date(j.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                            <span className={cx("min-w-0 flex-1 truncate font-mono", j.blocked && "text-bad line-through")}>{j.ip}</span>
                            {!x.blockedIps.includes(j.ip) && <button disabled={!!busy} onClick={() => void setBlocked(x, [...x.blockedIps, j.ip], "막았어요. 30초 안에 적용돼요.")} className={cx(small, "py-0.5 hover:border-bad/60 hover:text-bad")}>막기</button>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="mb-2 flex items-center gap-2 text-sm font-bold">막은 사람 <span className="font-normal text-muted">{x.blockedIps.length}</span><button onClick={() => void addBlock(x)} className={cx(small, "ml-auto")}>IP 직접 막기</button></div>
                    {x.blockedIps.length === 0 ? <p className="text-xs text-muted">없어요. 왼쪽 기록에서 [막기] 를 누르면 돼요.</p> : (
                      <div className="max-h-60 divide-y divide-line overflow-y-auto">
                        {x.blockedIps.map((ip) => (
                          <div key={ip} className="flex items-center gap-3 py-1.5 text-xs">
                            <span className="min-w-0 flex-1 truncate font-mono">{ip}</span>
                            <button disabled={!!busy} onClick={() => void setBlocked(x, x.blockedIps.filter((y) => y !== ip), "풀었어요.")} className={cx(small, "py-0.5")}>풀기</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
              </div>
            ))}
          </div>

          {(
            <form className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); void create(); }}>
              <div className="flex rounded-full bg-white/[0.05] p-0.5 text-sm font-semibold">
                {(["http", "java", "bedrock", "tcp", "udp"] as const).map((k) => {
                  const locked = !d.plan.kinds.includes(k);
                  return (
                    <button key={k} type="button" disabled={locked} onClick={() => setKind(k)} title={locked ? "프로 플랜에서 쓸 수 있어요" : undefined}
                      className={cx("rounded-full px-4 py-2 transition disabled:opacity-35", kind === k ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>
                      {KIND_LABEL[k]}{locked && " · 프로"}
                    </button>
                  );
                })}
              </div>
              <input value={lport} onChange={(e) => setLport(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" placeholder={`내 포트 ${d.kinds[kind].port}`} className="w-32 rounded-full border border-line bg-white/[0.03] px-4 py-2.5 text-sm outline-none focus:border-accent" />
              <button disabled={busy === "create"} className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a] disabled:opacity-40">만들기</button>
            </form>
          )}
        </section>

        {/* 플랜 */}
        <section className="grid gap-4 md:grid-cols-2">
          {([d.plans.FREE, d.plans.PRO] as Plan[]).map((p) => {
            const mine = p.id === d.plan.id;
            const isPro = p.id === "PRO";
            return (
              <div key={p.id} className={cx("flex flex-col rounded-3xl border p-7", isPro ? "border-accent/50 bg-accent/[0.06]" : "border-line bg-white/[0.02]")}>
                <div className="flex items-center justify-between"><span className={cx("text-sm font-bold", isPro && "text-accent")}>{p.name}</span>{mine && <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs">지금 플랜</span>}</div>
                <div className="mt-3 text-3xl font-extrabold">{p.priceKrw ? `${p.priceKrw.toLocaleString()}원` : "0원"}<span className="text-sm font-normal text-muted">{p.priceKrw ? " / 30일" : ""}</span></div>
                {isPro && <div className="mt-1 text-xs text-[#6ee7a0]">호스팅 유료 요금제를 쓰면 무료</div>}
                <ul className="mt-5 flex-1 space-y-2 text-sm text-white/80">
                  {p.features.map((f) => <li key={f} className="flex gap-2"><span className="text-[#6ee7a0]">✓</span>{f}</li>)}
                </ul>
                {isPro && d.viaHosting && <div className="mt-6 rounded-full bg-[#6ee7a0]/15 py-3 text-center text-sm font-bold text-[#6ee7a0]">호스팅 이용 중 · 무료</div>}
                {isPro && !d.viaHosting && (
                  <button disabled={busy === "pro"} onClick={() => void buy()} className="mt-6 rounded-full bg-white py-3 text-sm font-bold text-[#05060a] disabled:opacity-40">
                    {pro ? `30일 연장 · ${d.proUntil ? new Date(d.proUntil).toLocaleDateString("ko-KR") : ""}까지` : "프로로 바꾸기"}
                  </button>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
