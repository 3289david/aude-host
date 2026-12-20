"use client";
import { useEffect, useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Input, Field, Loading, useApi, useAction, Badge, Toggle, Copy, Select, cx } from "@/components/ui";

type Role = "ADMIN" | "MEMBER" | "BILLING" | "VIEWER";
type S = {
  callbackUrl: string;
  saml: { entityId: string; acsUrl: string; metadataUrl: string };
  sso: {
    protocol: "oidc" | "saml"; issuer: string; clientId: string; entryPoint: string; certInfo: { subject: string; validTo: string } | null;
    emailDomain: string; enabled: boolean; verified: boolean; txtName: string; txtValue: string;
    defaultRole: Role; groupRoles: Record<string, Role>; autoJoin: boolean;
  } | null;
};

const PRESETS: [string, string][] = [
  ["Google Workspace", "https://accounts.google.com"],
  ["Microsoft Entra ID", "https://login.microsoftonline.com/<테넌트 ID>/v2.0"],
  ["Okta", "https://<회사>.okta.com"],
];
const ROLES: [Role, string][] = [["ADMIN", "관리자"], ["MEMBER", "멤버"], ["BILLING", "결제 담당"], ["VIEWER", "보기만"]];
const area = "w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 font-mono text-xs outline-none focus:border-accent";

function CopyRow({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="w-28 shrink-0 font-sans text-muted">{label}</span><span className="min-w-0 flex-1 truncate">{value}</span><Copy text={value} /></div>;
}

/** 회사 SSO (OpenID Connect · SAML 2.0) 설정 */
export function SsoSettings({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const d = useApi<S>(`/api/workspaces/${workspaceId}/sso`);
  const { busy, run } = useAction();
  const [protocol, setProtocol] = useState<"oidc" | "saml">("oidc");
  const [f, setF] = useState({ issuer: "", clientId: "", clientSecret: "", emailDomain: "", metadata: "", entryPoint: "", cert: "" });
  const [manual, setManual] = useState(false);
  useEffect(() => {
    const s = d.data?.sso;
    if (s) { setProtocol(s.protocol); setF((x) => ({ ...x, issuer: s.issuer, clientId: s.clientId, emailDomain: s.emailDomain, entryPoint: s.entryPoint })); }
  }, [d.data]);
  if (!d.data) return <Loading error={d.error} />;
  const s = d.data.sso, sp = d.data.saml;
  const saml = protocol === "saml";
  const ready = f.emailDomain && (saml ? f.metadata.trim() || (f.issuer && f.entryPoint && (f.cert || s?.certInfo)) : f.issuer && f.clientId);
  const save = () => run("save", async () => {
    const body = saml
      ? { protocol, emailDomain: f.emailDomain, ...(f.metadata.trim() ? { metadata: f.metadata } : { issuer: f.issuer, entryPoint: f.entryPoint, cert: f.cert || undefined }) }
      : { protocol, emailDomain: f.emailDomain, issuer: f.issuer, clientId: f.clientId, clientSecret: f.clientSecret || undefined };
    await api(`/api/workspaces/${workspaceId}/sso`, { method: "PUT", body });
    setF({ ...f, clientSecret: "", metadata: "", cert: "" });
    await d.reload();
  }, "SSO 설정을 저장했어요.");

  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">회사 SSO</h2>
        {s && <Badge tone={s.enabled ? "ok" : s.verified ? "brand" : "warn"}>{s.enabled ? "켜짐" : s.verified ? "도메인 확인됨" : "도메인 확인 전"}</Badge>}
        <div className="ml-auto flex rounded-full border border-line bg-white/[0.03] p-1 text-xs">
          {(["oidc", "saml"] as const).map((p) => <button key={p} type="button" disabled={!canEdit} onClick={() => setProtocol(p)} className={cx("rounded-full px-3 py-1.5 font-semibold transition", protocol === p ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{p === "oidc" ? "OpenID Connect" : "SAML 2.0"}</button>)}
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">처음 로그인한 직원은 아래에서 정한 역할로 들어와요.</p>

      <div className="mt-5 rounded-2xl border border-line bg-white/[0.02] p-4 text-sm">
        <div className="font-semibold">1. 회사 로그인 서비스에 Audest 를 앱으로 등록해 주세요</div>
        {saml ? <>
          <p className="mt-1 text-muted">SAML 앱을 만들고 아래 값을 넣거나, 메타데이터 주소를 그대로 올리면 돼요. 이름 ID 는 이메일로 보내 주세요.</p>
          <div className="mt-2 space-y-2">
            <CopyRow label="ACS URL" value={sp.acsUrl} />
            <CopyRow label="Entity ID" value={sp.entityId} />
            <CopyRow label="메타데이터" value={sp.metadataUrl} />
          </div>
        </> : <>
          <p className="mt-1 text-muted">앱 종류는 &quot;웹 애플리케이션 (OpenID Connect)&quot;, 돌아올 주소(Redirect URI)는 아래 주소예요.</p>
          <div className="mt-2"><CopyRow label="Redirect URI" value={d.data.callbackUrl} /></div>
        </>}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="회사 이메일 도메인"><Input value={f.emailDomain} onChange={(e) => setF({ ...f, emailDomain: e.target.value })} placeholder="company.co.kr" disabled={!canEdit} /></Field>
        {!saml && <>
          <Field label="Issuer 주소" hint={<span>{PRESETS.map(([n, u]) => <button key={n} type="button" className="mr-2 underline" onClick={() => setF({ ...f, issuer: u })}>{n}</button>)}</span>}>
            <Input value={f.issuer} onChange={(e) => setF({ ...f, issuer: e.target.value })} placeholder="https://accounts.google.com" disabled={!canEdit} />
          </Field>
          <Field label="Client ID"><Input value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })} disabled={!canEdit} /></Field>
          <Field label="Client Secret" hint={s?.protocol === "oidc" ? "바꿀 때만 적어 주세요." : undefined}><Input type="password" value={f.clientSecret} onChange={(e) => setF({ ...f, clientSecret: e.target.value })} placeholder={s?.protocol === "oidc" ? "••••••••" : ""} disabled={!canEdit} /></Field>
        </>}
      </div>
      {saml && (
        <div className="mt-3 space-y-3">
          {s?.protocol === "saml" && s.certInfo && <p className="text-xs text-muted">지금 IdP: <span className="text-white">{s.issuer}</span> · 인증서 {s.certInfo.subject}, {dt(s.certInfo.validTo)}까지</p>}
          {!manual ? (
            <Field label="IdP 메타데이터" hint={<button type="button" className="underline" onClick={() => setManual(true)}>직접 적기</button>}>
              <textarea value={f.metadata} onChange={(e) => setF({ ...f, metadata: e.target.value })} rows={4} placeholder="https://... 메타데이터 주소 또는 <EntityDescriptor ...> XML" className={area} disabled={!canEdit} />
            </Field>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="IdP Entity ID" hint={<button type="button" className="underline" onClick={() => setManual(false)}>메타데이터로 넣기</button>}><Input value={f.issuer} onChange={(e) => setF({ ...f, issuer: e.target.value })} disabled={!canEdit} /></Field>
              <Field label="IdP 로그인 주소 (SSO URL)"><Input value={f.entryPoint} onChange={(e) => setF({ ...f, entryPoint: e.target.value })} placeholder="https://" disabled={!canEdit} /></Field>
              <div className="sm:col-span-2"><Field label="IdP 서명 인증서" hint={s?.certInfo ? "바꿀 때만 넣어 주세요." : undefined}><textarea value={f.cert} onChange={(e) => setF({ ...f, cert: e.target.value })} rows={4} placeholder="-----BEGIN CERTIFICATE-----" className={area} disabled={!canEdit} /></Field></div>
            </div>
          )}
        </div>
      )}
      {canEdit && <Button className="mt-3" loading={busy === "save"} disabled={!ready} onClick={() => void save()}>저장</Button>}

      {s && (
        <div className="mt-6 space-y-5 border-t border-line pt-5 text-sm">
          <div>
            <div className="font-semibold">2. 회사 도메인 확인</div>
            <p className="mt-1 text-muted">회사 도메인의 DNS 에 아래 TXT 레코드를 넣은 뒤 확인을 눌러 주세요.</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2"><CopyRow label="이름" value={s.txtName} /><CopyRow label="값" value={s.txtValue} /></div>
            {canEdit && !s.verified && <Button className="mt-2" variant="ghost" loading={busy === "verify"} onClick={() => run("verify", async () => { await api(`/api/workspaces/${workspaceId}/sso`, { method: "POST" }); await d.reload(); }, "회사 도메인을 확인했어요.")}>확인하기</Button>}
            {s.verified && <div className="mt-3"><Toggle checked={s.autoJoin} disabled={!canEdit} onChange={(v) => void run("aj", async () => { await api(`/api/workspaces/${workspaceId}/auto-join`, { method: "PATCH", body: { enabled: v } }); await d.reload(); }, v ? `@${s.emailDomain} 이메일로 로그인하면 자동으로 들어와요.` : "자동 가입을 껐어요.")} label={`@${s.emailDomain} 이메일을 확인한 사람은 로그인하면 자동으로 멤버로`} /></div>}
          </div>
          <Roles workspaceId={workspaceId} canEdit={canEdit} initial={s} reload={d.reload} />
          <div>
            <div className="font-semibold">4. 켜기</div>
            <div className="mt-2"><Toggle checked={s.enabled} disabled={!canEdit} onChange={(v) => void run("on", async () => { await api(`/api/workspaces/${workspaceId}/sso`, { method: "PATCH", body: { enabled: v } }); await d.reload(); }, v ? "SSO 를 켰어요. 로그인 화면의 '회사 계정(SSO)' 으로 들어올 수 있어요." : "SSO 를 껐어요.")} label={`@${s.emailDomain} 직원이 회사 계정으로 로그인`} /></div>
          </div>
        </div>
      )}
    </section>
  );
}

/** 처음 들어온 직원의 역할 · 회사 그룹 → 역할 */
function Roles({ workspaceId, canEdit, initial, reload }: { workspaceId: string; canEdit: boolean; initial: { defaultRole: Role; groupRoles: Record<string, Role> }; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [def, setDef] = useState<Role>(initial.defaultRole);
  const [rows, setRows] = useState<[string, Role][]>(Object.entries(initial.groupRoles));
  const set = (i: number, v: [string, Role]) => setRows(rows.map((r, j) => (j === i ? v : r)));
  return (
    <div>
      <div className="font-semibold">3. 역할</div>
      <p className="mt-1 text-muted">회사 그룹을 역할에 이어 두면 로그인할 때마다 역할을 맞춰요. 여러 그룹이면 높은 역할을 줘요.</p>
      <div className="mt-3 flex items-center gap-3">
        <span className="w-40 shrink-0 text-muted">처음 들어온 직원</span>
        <Select aria-label="기본 역할" className="!w-36" value={def} disabled={!canEdit} onChange={(e) => setDef(e.target.value as Role)}>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      </div>
      <div className="mt-2 space-y-2">
        {rows.map(([g, r], i) => (
          <div key={i} className="flex items-center gap-3">
            <Input className="!w-40 shrink-0" value={g} onChange={(e) => set(i, [e.target.value, r])} placeholder="그룹 이름" disabled={!canEdit} />
            <Select aria-label="그룹 역할" className="!w-36" value={r} disabled={!canEdit} onChange={(e) => set(i, [g, e.target.value as Role])}>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            {canEdit && <button type="button" className="text-xs text-muted hover:text-white" onClick={() => setRows(rows.filter((_, j) => j !== i))}>빼기</button>}
          </div>
        ))}
      </div>
      {canEdit && <div className="mt-3 flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => setRows([...rows, ["", "MEMBER"]])}>그룹 더하기</Button>
        <Button size="sm" loading={busy === "roles"} onClick={() => run("roles", async () => { await api(`/api/workspaces/${workspaceId}/sso`, { method: "PATCH", body: { defaultRole: def, groupRoles: Object.fromEntries(rows.filter(([g]) => g.trim())) } }); await reload(); }, "역할을 저장했어요.")}>역할 저장</Button>
      </div>}
    </div>
  );
}
