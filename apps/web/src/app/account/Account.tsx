"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, dt } from "@/lib/api";
import { Loading, useApi, useAction, Copy, cx } from "@/components/ui";

type Me = { id: string; email: string; name: string; emailVerified: boolean; phoneVerified: boolean; totpEnabled: boolean; discord: { username: string } | null; github: { login: string } | null; hasPassword: boolean; referralCode: string };
type Tok = { id: string; name: string; prefix: string; scopes: string[]; serverId: string | null; lastUsedAt: string | null; createdAt: string };
type Env = { id: string; name: string; vars: Record<string, string> };
type Srv = { id: string; name: string; owner: boolean };
type Tab = "me" | "security" | "links" | "dev";

declare global { interface Window { IMP?: { init: (c: string) => void; certification: (p: Record<string, unknown>, cb: (r: { success: boolean; imp_uid: string; error_msg?: string }) => void) => void } } }

const TABS: [Tab, string][] = [["me", "내 정보"], ["security", "보안"], ["links", "연결"], ["dev", "개발자"]];

/* 공통 모양 */
const input = "w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 outline-none transition placeholder:text-white/25 focus:border-accent";
const primary = "shrink-0 rounded-full bg-white px-5 py-3 text-sm font-bold text-[#05060a] transition hover:-translate-y-px disabled:opacity-40";
const ghost = "shrink-0 rounded-full border border-line px-4 py-2 text-sm text-muted transition hover:border-white/30 hover:text-white";
function Box({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <h2 className="text-lg font-bold">{title}</h2>
      {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return <div className="flex min-h-[56px] items-center justify-between gap-4 py-2">{label}<div className="shrink-0">{children}</div></div>;
}
const Ok = ({ children }: { children: React.ReactNode }) => <span className="rounded-full bg-ok/15 px-3 py-1 text-sm font-semibold text-ok">{children}</span>;

export function Account({ portoneCode }: { portoneCode: string | null }) {
  const me = useApi<Me>("/api/me");
  const sp = useSearchParams();
  const [tab, setTab] = useState<Tab>((sp.get("tab") as Tab) ?? "me");
  // #tokens · #env 로 들어오면 개발자 탭
  useEffect(() => {
    const check = () => { if (["#tokens", "#env"].includes(window.location.hash)) setTab("dev"); };
    check();
    window.addEventListener("hashchange", check);
    return () => window.removeEventListener("hashchange", check);
  }, []);
  if (!me.data) return <Loading error={me.error} />;
  const u = me.data;
  const msg = sp.get("linked") ? `${sp.get("linked")} 계정을 연결했어요.` : sp.get("error") ? `연결하지 못했어요: ${sp.get("error")}` : null;

  return (
    <div className="space-y-8">
      {/* 한 줄: 나 · 탭 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-accent to-[#c4b2ff] text-2xl font-extrabold text-[#05060a]">{u.name.slice(0, 1)}</div>
          <div><div className="text-2xl font-extrabold">{u.name}</div><div className="text-sm text-muted">{u.email}</div></div>
        </div>
        <div className="flex rounded-full border border-line bg-white/[0.03] p-1 text-sm">
          {TABS.map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={cx("rounded-full px-4 py-2 font-semibold transition sm:px-5", tab === id ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{label}</button>
          ))}
        </div>
      </div>
      {msg && <div className="rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm">{msg}</div>}
      <div key={tab} className="tab-in-r mx-auto max-w-3xl space-y-5">
        {tab === "me" && <Profile u={u} reload={me.reload} portoneCode={portoneCode} />}
        {tab === "security" && <Security u={u} reload={me.reload} />}
        {tab === "links" && <Links u={u} />}
        {tab === "dev" && <><Tokens /><EnvGroups /></>}
      </div>
    </div>
  );
}

function Profile({ u, reload, portoneCode }: { u: Me; reload: () => Promise<unknown>; portoneCode: string | null }) {
  const { busy, run } = useAction();
  const [name, setName] = useState(u.name);
  const phone = async () => {
    if (!portoneCode) throw new Error("본인인증이 아직 준비되지 않았어요.");
    if (!window.IMP) await new Promise<void>((res, rej) => { const sc = document.createElement("script"); sc.src = "https://cdn.iamport.kr/v1/iamport.js"; sc.onload = () => res(); sc.onerror = () => rej(new Error("인증 모듈을 불러오지 못했어요.")); document.head.appendChild(sc); });
    window.IMP!.init(portoneCode);
    const impUid = await new Promise<string>((res, rej) => window.IMP!.certification({ popup: true }, (r) => (r.success ? res(r.imp_uid) : rej(new Error(r.error_msg ?? "인증을 취소했어요.")))));
    await api("/api/me/phone", { body: { impUid, purpose: "payment" } });
    await reload();
  };
  return (
    <Box title="내 정보">
      <label className="text-sm text-muted">이름</label>
      <div className="mt-2 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
        <button disabled={!name.trim() || name === u.name || busy === "n"} className={primary} onClick={() => run("n", async () => { await api("/api/me", { method: "PATCH", body: { name } }); await reload(); }, "저장했어요.")}>저장</button>
      </div>
      <div className="mt-6 divide-y divide-line border-t border-line">
        <Row label={<div><div className="font-semibold">이메일</div><div className="text-sm text-muted">{u.email}</div></div>}>
          {u.emailVerified ? <Ok>인증됨</Ok> : <button className={ghost} onClick={() => run("rs", () => api("/api/auth/resend", { method: "POST" }), "인증 메일을 다시 보냈어요.")}>인증 메일 보내기</button>}
        </Row>
        <Row label={<div><div className="font-semibold">휴대폰 본인인증</div><div className="text-sm text-muted">결제할 때 필요해요</div></div>}>
          {u.phoneVerified ? <Ok>완료</Ok> : <button disabled={busy === "ph"} className={ghost} onClick={() => run("ph", phone, "본인인증을 마쳤어요.")}>인증하기</button>}
        </Row>
      </div>
    </Box>
  );
}

function Security({ u, reload }: { u: Me; reload: () => Promise<unknown> }) {
  const { run } = useAction();
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [totp, setTotp] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  return (
    <>
      <Box title={u.hasPassword ? "비밀번호 바꾸기" : "비밀번호 만들기"}>
        <div className="space-y-2">
          {u.hasPassword && <input type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} placeholder="지금 비밀번호" className={input} />}
          <div className="flex gap-2">
            <input type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} placeholder="새 비밀번호 (8자 이상)" className={input} />
            <button disabled={pw.newPassword.length < 8} className={primary} onClick={() => run("pw", async () => { await api("/api/me", { method: "PATCH", body: pw }); setPw({ currentPassword: "", newPassword: "" }); await reload(); }, "바꿨어요.")}>저장</button>
          </div>
        </div>
      </Box>
      <Box title="2단계 인증" sub="로그인할 때 인증 앱의 6자리 코드를 한 번 더 확인해요.">
        {u.totpEnabled ? (
          <div className="flex flex-wrap items-center gap-2">
            <Ok>켜짐</Ok>
            <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="코드 6자리" inputMode="numeric" className={cx(input, "max-w-[180px]")} />
            <button disabled={code.length !== 6} className={ghost} onClick={() => run("off", async () => { await api("/api/auth/totp/disable", { body: { code } }); setCode(""); await reload(); }, "껐어요.")}>끄기</button>
          </div>
        ) : totp ? (
          <div className="flex flex-wrap items-start gap-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={totp.qr} alt="QR" className="h-40 w-40 rounded-2xl bg-white p-2" />
            <div className="min-w-0 flex-1 space-y-3">
              <p className="text-sm text-muted">인증 앱으로 QR 을 찍고 나온 숫자를 적어 주세요.</p>
              <p className="break-all font-mono text-xs text-white/50">{totp.secret}</p>
              <div className="flex gap-2">
                <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="코드 6자리" inputMode="numeric" className={input} />
                <button disabled={code.length !== 6} className={primary} onClick={() => run("on", async () => { await api("/api/auth/totp/enable", { body: { code } }); setTotp(null); setCode(""); await reload(); }, "2단계 인증을 켰어요.")}>켜기</button>
              </div>
            </div>
          </div>
        ) : <button className={primary} onClick={() => run("setup", async () => setTotp(await api("/api/auth/totp/setup", { method: "POST" })))}>켜기</button>}
      </Box>
    </>
  );
}

function Links({ u }: { u: Me }) {
  return (
    <Box title="연결된 계정" sub="연결하면 그 계정으로 바로 로그인할 수 있어요.">
      <div className="divide-y divide-line">
        <Row label={<div className="font-semibold">디스코드</div>}>{u.discord ? <Ok>{u.discord.username}</Ok> : <a href="/api/auth/discord?next=/account" className={ghost}>연결하기</a>}</Row>
        <Row label={<div className="font-semibold">GitHub</div>}>{u.github ? <Ok>{u.github.login}</Ok> : <a href="/api/auth/github" className={ghost}>연결하기</a>}</Row>
      </div>
    </Box>
  );
}

const SCOPE: Record<string, string> = { "servers:read": "서버 보기", "servers:power": "전원", "servers:deploy": "배포", "usage:read": "사용량" };

function Tokens() {
  const d = useApi<{ tokens: Tok[]; scopes: string[] }>("/api/me/tokens");
  const servers = useApi<Srv[]>("/api/servers");
  const { run } = useAction();
  const [f, setF] = useState({ name: "", scopes: ["servers:read"] as string[], serverId: "" });
  const [created, setCreated] = useState<string | null>(null);
  const tokens = d.data?.tokens ?? [];
  return (
    <div id="tokens">
      <Box title="API 토큰" sub="GitHub Actions 같은 곳에서 서버를 다룰 때 써요.">
        <div className="grid gap-2 sm:grid-cols-[1fr_180px_auto]">
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="토큰 이름" className={input} />
          <select value={f.serverId} onChange={(e) => setF({ ...f, serverId: e.target.value })} className={cx(input, "bg-[#0b0a14]")}>
            <option value="">모든 서버</option>{servers.data?.filter((s) => s.owner).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button disabled={!f.name.trim() || !f.scopes.length} className={primary} onClick={() => run("c", async () => { const r = await api<{ token: string }>("/api/me/tokens", { body: { name: f.name, scopes: f.scopes, serverId: f.serverId || undefined } }); setCreated(r.token); setF({ ...f, name: "" }); await d.reload(); })}>만들기</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {d.data?.scopes.map((sc) => {
            const on = f.scopes.includes(sc);
            return <button key={sc} onClick={() => setF({ ...f, scopes: on ? f.scopes.filter((x) => x !== sc) : [...f.scopes, sc] })} className={cx("rounded-full border px-3 py-1.5 text-sm transition", on ? "border-accent bg-accent/15 text-white" : "border-line text-muted hover:text-white")}>{on ? "✓ " : ""}{SCOPE[sc] ?? sc}</button>;
          })}
        </div>
        {created && (
          <div className="mt-4 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
            <div className="flex items-center gap-3"><span className="min-w-0 flex-1 break-all font-mono">{created}</span><Copy text={created} /></div>
            <div className="mt-1 text-xs text-warn">지금만 보여요. 꼭 복사해 두세요.</div>
          </div>
        )}
        {tokens.length > 0 && (
          <div className="mt-5 divide-y divide-line border-t border-line">
            {tokens.map((t) => (
              <Row key={t.id} label={<div className="min-w-0"><div className="font-semibold">{t.name} <span className="font-mono text-xs text-muted">{t.prefix}…</span></div><div className="truncate text-xs text-muted">{t.scopes.map((s) => SCOPE[s] ?? s).join(" · ")}{t.serverId ? " · 서버 하나만" : ""} · {t.lastUsedAt ? `${dt(t.lastUsedAt)} 사용` : "아직 안 씀"}</div></div>}>
                <button className="text-sm text-muted hover:text-bad" onClick={() => { if (confirm(`"${t.name}" 토큰을 지울까요?`)) void run("d", async () => { await api(`/api/me/tokens/${t.id}`, { method: "DELETE" }); await d.reload(); }); }}>지우기</button>
              </Row>
            ))}
          </div>
        )}
      </Box>
    </div>
  );
}

function EnvGroups() {
  const d = useApi<Env[]>("/api/env-groups");
  const { run } = useAction();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const parse = (t: string) => Object.fromEntries(t.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
  const groups = d.data ?? [];
  return (
    <div id="env">
      <Box title="환경변수 묶음" sub="여러 서버에 같은 값을 한 번에 넣을 수 있어요.">
        <div className="space-y-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="묶음 이름" className={input} />
          <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={"DATABASE_URL=...\nAPI_KEY=..."} className={cx(input, "resize-none font-mono text-sm")} />
          <button disabled={!name.trim() || !Object.keys(parse(text)).length} className={primary} onClick={() => run("c", async () => { await api("/api/env-groups", { body: { name, vars: parse(text) } }); setName(""); setText(""); await d.reload(); }, "만들었어요.")}>만들기</button>
        </div>
        {groups.length > 0 && (
          <div className="mt-5 divide-y divide-line border-t border-line">
            {groups.map((g) => (
              <Row key={g.id} label={<div className="min-w-0"><div className="font-semibold">{g.name}</div><div className="truncate font-mono text-xs text-muted">{Object.keys(g.vars).join(", ")}</div></div>}>
                <button className="text-sm text-muted hover:text-bad" onClick={() => { if (confirm(`"${g.name}" 묶음을 지울까요?`)) void run("d", async () => { await api(`/api/env-groups/${g.id}`, { method: "DELETE" }); await d.reload(); }); }}>지우기</button>
              </Row>
            ))}
          </div>
        )}
      </Box>
    </div>
  );
}
