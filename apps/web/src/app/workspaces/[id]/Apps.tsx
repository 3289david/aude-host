"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Input, Field, Copy, Loading, Toggle, Badge, useApi, useAction, ask, cx } from "@/components/ui";
import { Locked } from "./Locked";

type Access = "MEMBERS" | "ASSIGNED" | "ANYONE";
type App = { id: string; name: string; logoUrl: string | null; brandColor: string | null; clientId: string; confidential: boolean; redirectUris: string[]; logoutUris: string[]; backchannelUri: string | null; scopes: string[]; accessMode: Access; accessTtl: number; refreshTtl: number; sandbox: boolean; enabled: boolean };
type Detail = { app: App; issuer: string; users: { name: string; email: string; role: string; blocked: boolean }[]; events: { id: string; type: string; detail: string | null; ip: string | null; createdAt: string; user: string | null }[]; recent: { type: string; n: number; people: number }[] };

const EVENT: Record<string, string> = { login: "로그인", token: "토큰 발급", refresh: "토큰 연장", logout: "로그아웃", denied: "거절" };
const WHO: Record<Access, string> = { MEMBERS: "워크스페이스 멤버 모두", ASSIGNED: "아래에서 고른 멤버만", ANYONE: "Audest 계정이 있는 누구나" };
const SCOPE: [string, string][] = [["profile", "이름 · 사진"], ["email", "이메일"], ["roles", "역할"], ["offline_access", "로그아웃 뒤에도 접근"]];
const box = "rounded-3xl border border-line bg-white/[0.02] p-6";
const area = "mt-1 w-full rounded-xl border border-line bg-white/[0.03] px-3 py-2 font-mono text-xs outline-none focus:border-accent";
const lines = (s: string) => s.split(/\s+/).filter(Boolean);

function Secret({ value }: { value: string }) {
  return <div className="pop-in rounded-2xl border border-accent/40 bg-accent/10 p-4 text-sm"><b>비밀 키(Client Secret)</b>예요. 지금 한 번만 보여 드리니 서버의 환경변수에 넣어 주세요.<div className="mt-2 flex items-center gap-2 font-mono text-xs"><span className="min-w-0 flex-1 break-all">{value}</span><Copy text={value} /></div></div>;
}

/** 우리 서비스에 "Audest 로 로그인" 붙이기 (Audest Identity) */
export function Apps({ workspaceId }: { workspaceId: string }) {
  const d = useApi<{ apps: App[]; enterprise: boolean; issuer: string }>(`/api/workspaces/${workspaceId}/apps`);
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: "", uri: "", confidential: true }), [secret, setSecret] = useState(""), [open, setOpen] = useState<string | null>(null);
  if (!d.data) return <Loading error={d.error} />;
  if (!d.data.enterprise) return <Locked title="Audest Identity" text="회사의 여러 서비스에 Audest 로그인을 붙여요. 직원은 한 번만 로그인하면 모든 서비스를 쓸 수 있고, 관리자는 서비스마다 누가 들어올지 정할 수 있어요." />;
  if (open) return <AppView id={open} back={() => { setOpen(null); void d.reload(); }} />;
  return (
    <>
      <section className={box}>
        <h2 className="text-lg font-bold">서비스 등록</h2>
        <p className="mt-1 text-sm text-muted">OpenID Connect 를 지원하는 서비스라면 무엇이든 붙일 수 있어요. 설정 주소(Issuer)는 <code className="text-white">{d.data.issuer}</code> 예요.</p>
        <form className="mt-5 space-y-3" onSubmit={(e) => { e.preventDefault(); void run("new", async () => { const a = await api<App & { secret: string | null }>(`/api/workspaces/${workspaceId}/apps`, { body: { name: f.name, redirectUris: lines(f.uri), confidential: f.confidential } }); setSecret(a.secret ?? ""); setF({ name: "", uri: "", confidential: true }); await d.reload(); }, "서비스를 만들었어요."); }}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="서비스 이름"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="사내 위키" maxLength={60} /></Field>
            <Field label="로그인 뒤 돌아갈 주소 (Redirect URI)"><Input value={f.uri} onChange={(e) => setF({ ...f, uri: e.target.value })} placeholder="http://localhost:8080/callback" /></Field>
          </div>
          <Toggle checked={f.confidential} onChange={(v) => setF({ ...f, confidential: v })} label={f.confidential ? "서버가 있는 서비스 (비밀 키를 써요)" : "브라우저 · 모바일 앱 (비밀 키 없이 PKCE 로 확인해요)"} />
          <Button loading={busy === "new"} disabled={f.name.trim().length < 2 || !f.uri}>만들기</Button>
        </form>
        {secret && <div className="mt-4"><Secret value={secret} /></div>}
      </section>
      <section className={box}>
        <h2 className="text-lg font-bold">서비스 {d.data.apps.length}개</h2>
        <ul className="stagger mt-4 space-y-2">{d.data.apps.map((a) => (
          <li key={a.id}><button onClick={() => { setSecret(""); setOpen(a.id); }} className="flex w-full items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left transition hover:border-accent/50">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: a.brandColor ?? "#8b6cff" }} /><span className="min-w-0 flex-1"><span className="block font-semibold">{a.name}</span><span className="block truncate font-mono text-xs text-muted">{a.clientId}</span></span>
            <Badge tone={!a.enabled ? "bad" : a.sandbox ? "warn" : "ok"}>{!a.enabled ? "꺼짐" : a.sandbox ? "시험 중" : "사용 중"}</Badge></button></li>
        ))}</ul>
        {d.data.apps.length === 0 && <p className="text-sm text-muted">아직 없어요.</p>}
      </section>
    </>
  );
}

function AppView({ id, back }: { id: string; back: () => void }) {
  const url = `/api/workspaces/apps/${id}`;
  const d = useApi<Detail>(url);
  if (!d.data) return <Loading error={d.error} />;
  return <AppForm key={id} d={d.data} url={url} reload={d.reload} back={back} />;
}

function AppForm({ d, url, reload, back }: { d: Detail; url: string; reload: () => Promise<unknown>; back: () => void }) {
  const a = d.app;
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: a.name, logoUrl: a.logoUrl ?? "", brandColor: a.brandColor ?? "", redirectUris: a.redirectUris.join("\n"), logoutUris: a.logoutUris.join("\n"), backchannelUri: a.backchannelUri ?? "", scopes: a.scopes, accessMode: a.accessMode, accessMin: a.accessTtl / 60, refreshDay: a.refreshTtl / 86400 });
  const [secret, setSecret] = useState(""), [u, setU] = useState({ email: "", role: "user" });
  const patch = (body: Record<string, unknown>, msg: string) => run("save", async () => { await api(url, { method: "PATCH", body }); await reload(); }, msg);
  const user = (body: Record<string, unknown>, msg: string) => run("user", async () => { await api(url, { body: { kind: "user", ...body } }); await reload(); }, msg);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3"><button onClick={back} className="text-sm text-muted hover:text-white">← 서비스 목록</button><span className="text-xl font-extrabold">{a.name}</span><Badge tone={!a.enabled ? "bad" : a.sandbox ? "warn" : "ok"}>{!a.enabled ? "꺼짐" : a.sandbox ? "시험 중" : "사용 중"}</Badge></div>
      <div className="stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["login", "refresh", "logout", "denied"] as const).map((k) => { const r = d.recent.find((x) => x.type === k); return <div key={k} className="rounded-2xl border border-line bg-white/[0.03] p-4"><div className="text-xs text-muted">{EVENT[k]} (14일)</div><div className="mt-1 text-2xl font-extrabold">{(r?.n ?? 0).toLocaleString()}</div>{k === "login" && <div className="text-xs text-muted">{r?.people ?? 0}명</div>}</div>; })}
      </div>
      <section className={box}>
        <h2 className="text-lg font-bold">연결 정보</h2>
        <div className="mt-4 space-y-2">{[["Issuer", d.issuer], ["Client ID", a.clientId], ["자동 설정 주소", `${d.issuer}/.well-known/openid-configuration`]].map(([l, v]) => <div key={l} className="flex items-center gap-3 rounded-xl bg-black/30 px-3 py-2 text-xs"><span className="w-24 shrink-0 text-muted">{l}</span><span className="min-w-0 flex-1 truncate font-mono">{v}</span><Copy text={v!} /></div>)}</div>
        {a.confidential && <Button variant="ghost" className="mt-3" loading={busy === "sec"} onClick={() => void (async () => { if (await ask.confirm("비밀 키를 새로 만들까요? 지금 쓰는 키는 바로 못 쓰게 돼요.")) await run("sec", async () => { setSecret((await api<{ secret: string }>(url, { body: { kind: "secret" } })).secret); }); })()}>비밀 키 새로 만들기</Button>}
        {secret && <div className="mt-3"><Secret value={secret} /></div>}
      </section>
      <section className={box}>
        <h2 className="text-lg font-bold">설정</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="이름"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="들어올 수 있는 사람"><select value={f.accessMode} onChange={(e) => setF({ ...f, accessMode: e.target.value as Access })} className="w-full rounded-xl border border-line bg-[#0d0f18] px-3 py-2.5 text-sm">{(Object.keys(WHO) as Access[]).map((k) => <option key={k} value={k}>{WHO[k]}</option>)}</select></Field>
          <Field label="로고 주소 (https)"><Input value={f.logoUrl} onChange={(e) => setF({ ...f, logoUrl: e.target.value })} /></Field>
          <Field label="로그인 화면 색"><Input value={f.brandColor} onChange={(e) => setF({ ...f, brandColor: e.target.value })} placeholder="#8b6cff" /></Field>
          <Field label="로그인 뒤 돌아갈 주소 (한 줄에 하나)"><textarea rows={3} className={area} value={f.redirectUris} onChange={(e) => setF({ ...f, redirectUris: e.target.value })} /></Field>
          <Field label="로그아웃 뒤 돌아갈 주소"><textarea rows={3} className={area} value={f.logoutUris} onChange={(e) => setF({ ...f, logoutUris: e.target.value })} /></Field>
          <Field label="로그아웃을 알릴 주소 (Back-Channel Logout)"><Input value={f.backchannelUri} onChange={(e) => setF({ ...f, backchannelUri: e.target.value })} placeholder="https://" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="액세스 토큰 (분)"><Input type="number" value={f.accessMin} onChange={(e) => setF({ ...f, accessMin: Number(e.target.value) })} /></Field><Field label="리프레시 토큰 (일)"><Input type="number" value={f.refreshDay} onChange={(e) => setF({ ...f, refreshDay: Number(e.target.value) })} /></Field></div>
        </div>
        <fieldset className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm"><legend className="mb-2 text-xs text-muted">서비스가 볼 수 있는 정보</legend>{SCOPE.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={f.scopes.includes(k)} onChange={(e) => setF({ ...f, scopes: e.target.checked ? [...f.scopes, k] : f.scopes.filter((x) => x !== k) })} />{l}</label>)}</fieldset>
        <Button className="mt-4" loading={busy === "save"} onClick={() => void patch({ name: f.name, logoUrl: f.logoUrl || null, brandColor: f.brandColor || null, redirectUris: lines(f.redirectUris), logoutUris: lines(f.logoutUris), backchannelUri: f.backchannelUri || null, scopes: f.scopes, accessMode: f.accessMode, accessTtl: f.accessMin * 60, refreshTtl: f.refreshDay * 86400 }, "저장했어요.")}>저장</Button>
        <div className="mt-6 space-y-3 border-t border-line pt-5">
          <Toggle checked={a.sandbox} onChange={(v) => void patch({ sandbox: v }, v ? "시험 모드로 바꿨어요." : "실제 서비스로 바꿨어요.")} label="시험 모드 (http://localhost 주소를 쓸 수 있어요)" />
          <Toggle checked={a.enabled} onChange={(v) => void patch({ enabled: v }, v ? "서비스를 켰어요." : "서비스를 껐어요. 아무도 로그인할 수 없어요.")} label="로그인 받기" />
        </div>
      </section>
      <section className={box}>
        <h2 className="text-lg font-bold">사람마다 역할 주기</h2>
        <p className="mt-1 text-sm text-muted">역할은 서비스에 <code>role</code> 값으로 전해져요. 막은 사람은 이 서비스에 로그인할 수 없어요.</p>
        <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void user(u, "역할을 줬어요.").then(() => setU({ email: "", role: "user" })); }}>
          <Input value={u.email} onChange={(e) => setU({ ...u, email: e.target.value })} placeholder="멤버 이메일" className="min-w-[200px] flex-1" /><Input value={u.role} onChange={(e) => setU({ ...u, role: e.target.value })} placeholder="admin" className="!w-36" /><Button disabled={!u.email.includes("@")} loading={busy === "user"}>넣기</Button>
        </form>
        <ul className="mt-3 divide-y divide-line text-sm">{d.users.map((x) => <li key={x.email} className="flex flex-wrap items-center gap-3 py-2"><span className="font-semibold">{x.name}</span><span className="text-xs text-muted">{x.email}</span><Badge tone={x.blocked ? "bad" : "brand"}>{x.blocked ? "막음" : x.role}</Badge><span className="ml-auto flex gap-3 text-xs text-muted"><button onClick={() => void user({ email: x.email, role: x.role, blocked: !x.blocked }, x.blocked ? "다시 들어올 수 있어요." : "막았어요.")} className="hover:text-white">{x.blocked ? "풀기" : "막기"}</button><button onClick={() => void user({ email: x.email, role: x.role, remove: true }, "뺐어요.")} className="hover:text-bad">빼기</button></span></li>)}</ul>
      </section>
      <section className={box}>
        <h2 className="text-lg font-bold">최근 기록</h2>
        <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto text-sm">{d.events.map((e) => <li key={e.id} className="flex flex-wrap gap-x-3 py-2"><span className="w-36 shrink-0 text-xs text-muted">{dt(e.createdAt)}</span><span className={cx(e.type === "denied" && "text-bad")}>{EVENT[e.type] ?? e.type}</span><span>{e.user}</span><span className="ml-auto font-mono text-xs text-muted">{e.ip}</span></li>)}{d.events.length === 0 && <li className="py-2 text-muted">아직 없어요.</li>}</ul>
      </section>
      <button className="text-sm text-muted hover:text-bad" onClick={() => void (async () => { if (await ask.confirm(`"${a.name}" 서비스를 지울까요? 이 서비스로는 더 로그인할 수 없어요.`)) await run("del", async () => { await api(url, { method: "DELETE" }); back(); }, "지웠어요."); })()}>서비스 지우기</button>
    </>
  );
}
