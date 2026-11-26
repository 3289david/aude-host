"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, dt } from "@/lib/api";
import { Button, Card, Input, Field, Loading, useApi, useAction, Table, Badge, Copy, Textarea } from "@/components/ui";

type Me = { id: string; email: string; name: string; emailVerified: boolean; phoneVerified: boolean; totpEnabled: boolean; discord: { username: string } | null; github: { login: string } | null; hasPassword: boolean; referralCode: string };
type Tok = { id: string; name: string; prefix: string; scopes: string[]; serverId: string | null; lastUsedAt: string | null; createdAt: string };
type Env = { id: string; name: string; vars: Record<string, string> };
type Srv = { id: string; name: string; owner: boolean };

declare global { interface Window { IMP?: { init: (c: string) => void; certification: (p: Record<string, unknown>, cb: (r: { success: boolean; imp_uid: string; error_msg?: string }) => void) => void } } }

export function Account({ portoneCode }: { portoneCode: string | null }) {
  const me = useApi<Me>("/api/me");
  const sp = useSearchParams();
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [totp, setTotp] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  if (!me.data) return <Loading error={me.error} />;
  const u = me.data;
  const msg = sp.get("linked") ? `${sp.get("linked")} 계정을 연결했습니다.` : sp.get("error") ? `연결 실패: ${sp.get("error")}` : null;

  const phone = async () => {
    if (!portoneCode) throw new Error("본인인증이 설정되지 않았습니다 (NEXT_PUBLIC_PORTONE_IMP_CODE).");
    if (!window.IMP) await new Promise<void>((res, rej) => { const sc = document.createElement("script"); sc.src = "https://cdn.iamport.kr/v1/iamport.js"; sc.onload = () => res(); sc.onerror = () => rej(new Error("인증 모듈 로드 실패")); document.head.appendChild(sc); });
    window.IMP!.init(portoneCode);
    const impUid = await new Promise<string>((res, rej) => window.IMP!.certification({ popup: true }, (r) => (r.success ? res(r.imp_uid) : rej(new Error(r.error_msg ?? "인증 취소")))));
    await api("/api/me/phone", { body: { impUid, purpose: "payment" } });
    await me.reload();
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg bg-panel2 p-3 text-sm">{msg}</div>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="프로필">
          <div className="space-y-1 text-sm"><div>{u.email} {u.emailVerified ? <Badge tone="ok">인증됨</Badge> : <Badge tone="warn">미인증</Badge>}</div></div>
          {!u.emailVerified && <Button size="sm" variant="ghost" className="mt-2" onClick={() => run("rs", () => api("/api/auth/resend", { method: "POST" }), "인증 메일을 다시 보냈습니다.")}>인증 메일 다시 보내기</Button>}
          <div className="mt-4 flex gap-2"><Input defaultValue={u.name} onChange={(e) => setName(e.target.value)} /><Button onClick={() => run("n", async () => { await api("/api/me", { method: "PATCH", body: { name } }); await me.reload(); }, "저장했습니다.")} disabled={!name}>이름 변경</Button></div>
        </Card>
        <Card title="비밀번호">
          {u.hasPassword && <Field label="현재 비밀번호"><Input type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>}
          <div className="mt-3"><Field label="새 비밀번호"><Input type="password" minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field></div>
          <Button className="mt-3" disabled={pw.newPassword.length < 8} onClick={() => run("pw", async () => { await api("/api/me", { method: "PATCH", body: pw }); setPw({ currentPassword: "", newPassword: "" }); }, "변경했습니다.")}>{u.hasPassword ? "변경" : "비밀번호 설정"}</Button>
        </Card>
        <Card title="2단계 인증 (TOTP)">
          {u.totpEnabled ? (
            <div className="space-y-3"><Badge tone="ok">사용 중</Badge><div className="flex gap-2"><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="현재 코드 6자리" /><Button variant="danger" onClick={() => run("off", async () => { await api("/api/auth/totp/disable", { body: { code } }); setCode(""); await me.reload(); }, "껐습니다.")}>끄기</Button></div></div>
          ) : totp ? (
            <div className="space-y-3"><img src={totp.qr} alt="QR" className="h-40 w-40 rounded bg-white p-1" /><p className="font-mono text-xs">{totp.secret}</p><div className="flex gap-2"><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="앱에 표시된 6자리" /><Button onClick={() => run("on", async () => { await api("/api/auth/totp/enable", { body: { code } }); setTotp(null); setCode(""); await me.reload(); }, "2단계 인증을 켰습니다.")}>확인</Button></div></div>
          ) : <Button onClick={() => run("setup", async () => setTotp(await api("/api/auth/totp/setup", { method: "POST" })))}>설정 시작</Button>}
        </Card>
        <Card title="연결된 계정 · 본인인증">
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">디스코드 {u.discord ? <Badge tone="ok">{u.discord.username}</Badge> : <a href="/api/auth/discord?next=/account" className="text-brand2">연결</a>}</div>
            <div className="flex items-center justify-between">GitHub {u.github ? <Badge tone="ok">{u.github.login}</Badge> : <a href="/api/auth/github" className="text-brand2">연결</a>}</div>
            <div className="flex items-center justify-between">휴대폰 본인인증 {u.phoneVerified ? <Badge tone="ok">완료</Badge> : <Button size="sm" loading={busy === "ph"} onClick={() => run("ph", phone, "본인인증을 완료했습니다.")}>인증하기</Button>}</div>
          </div>
        </Card>
      </div>
      <Tokens />
      <EnvGroups />
    </div>
  );
}

function Tokens() {
  const d = useApi<{ tokens: Tok[]; scopes: string[] }>("/api/me/tokens");
  const servers = useApi<Srv[]>("/api/servers");
  const { run } = useAction();
  const [f, setF] = useState({ name: "", scopes: ["servers:read"] as string[], serverId: "" });
  const [created, setCreated] = useState<string | null>(null);
  return (
    <Card title={<span id="tokens">API 토큰</span>}>
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="토큰 이름 (예: GitHub Actions)" />
        <select className="rounded-lg border border-line bg-panel2 px-3 py-2 text-sm" value={f.serverId} onChange={(e) => setF({ ...f, serverId: e.target.value })}><option value="">모든 서버</option>{servers.data?.filter((s) => s.owner).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <Button disabled={!f.name} onClick={() => run("c", async () => { const r = await api<{ token: string }>("/api/me/tokens", { body: { name: f.name, scopes: f.scopes, serverId: f.serverId || undefined } }); setCreated(r.token); await d.reload(); })}>발급</Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">{d.data?.scopes.map((sc) => <button key={sc} onClick={() => setF({ ...f, scopes: f.scopes.includes(sc) ? f.scopes.filter((x) => x !== sc) : [...f.scopes, sc] })} className={`rounded px-2 py-0.5 text-xs ${f.scopes.includes(sc) ? "bg-brand text-white" : "bg-line text-muted"}`}>{sc}</button>)}</div>
      {created && <div className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm"><div className="break-all font-mono">{created} <Copy text={created} /></div><div className="text-xs text-warn">이 토큰은 다시 볼 수 없습니다. 지금 저장하세요.</div></div>}
      <div className="mt-4"><Table head={["이름", "접두어", "권한", "마지막 사용", ""]} rows={(d.data?.tokens ?? []).map((t) => [t.name, <span key="p" className="font-mono text-xs">{t.prefix}...</span>, <span key="s" className="text-xs">{t.scopes.join(", ")}{t.serverId ? " (서버 지정)" : ""}</span>, dt(t.lastUsedAt), <button key="x" className="text-xs text-bad" onClick={() => run("d", async () => { await api(`/api/me/tokens/${t.id}`, { method: "DELETE" }); await d.reload(); })}>삭제</button>])} empty="토큰이 없습니다." /></div>
    </Card>
  );
}

function EnvGroups() {
  const d = useApi<Env[]>("/api/env-groups");
  const { run } = useAction();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const parse = (t: string) => Object.fromEntries(t.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]));
  return (
    <Card title={<span id="env">환경변수 그룹</span>}>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="그룹 이름" /><Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"DATABASE_URL=...\nAPI_KEY=..."} /><Button disabled={!name} onClick={() => run("c", async () => { await api("/api/env-groups", { body: { name, vars: parse(text) } }); setName(""); setText(""); await d.reload(); }, "만들었습니다.")}>만들기</Button></div>
        <div className="space-y-2">{(d.data ?? []).map((g) => <div key={g.id} className="rounded-lg bg-panel2 p-3 text-sm"><div className="flex justify-between"><b>{g.name}</b><button className="text-xs text-bad" onClick={() => run("d", async () => { await api(`/api/env-groups/${g.id}`, { method: "DELETE" }); await d.reload(); })}>삭제</button></div><div className="mt-1 font-mono text-xs text-muted">{Object.keys(g.vars).join(", ")}</div></div>)}</div>
      </div>
    </Card>
  );
}
