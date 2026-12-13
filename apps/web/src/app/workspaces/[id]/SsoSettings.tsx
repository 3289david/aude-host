"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, Input, Field, Loading, useApi, useAction, Badge, Toggle, Copy } from "@/components/ui";

type S = { callbackUrl: string; sso: { issuer: string; clientId: string; emailDomain: string; enabled: boolean; verified: boolean; txtName: string; txtValue: string } | null };

const PRESETS: [string, string][] = [
  ["Google Workspace", "https://accounts.google.com"],
  ["Microsoft Entra ID", "https://login.microsoftonline.com/<테넌트 ID>/v2.0"],
  ["Okta", "https://<회사>.okta.com"],
];

/** 회사 SSO (OpenID Connect) 설정 */
export function SsoSettings({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const d = useApi<S>(`/api/workspaces/${workspaceId}/sso`);
  const { busy, run } = useAction();
  const [f, setF] = useState({ issuer: "", clientId: "", clientSecret: "", emailDomain: "" });
  useEffect(() => { if (d.data?.sso) setF((x) => ({ ...x, issuer: d.data!.sso!.issuer, clientId: d.data!.sso!.clientId, emailDomain: d.data!.sso!.emailDomain })); }, [d.data]);
  if (!d.data) return <Loading error={d.error} />;
  const s = d.data.sso;
  return (
    <section className="rounded-3xl border border-line bg-white/[0.02] p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold">회사 SSO</h2>
        {s && <Badge tone={s.enabled ? "ok" : s.verified ? "brand" : "warn"}>{s.enabled ? "켜짐" : s.verified ? "도메인 확인됨" : "도메인 확인 전"}</Badge>}
      </div>
      <p className="mt-1 text-sm text-muted">직원이 회사 계정(Google Workspace · Microsoft · Okta 등)으로 로그인해요. 처음 로그인한 직원은 이 워크스페이스에 멤버로 들어와요.</p>

      <div className="mt-5 rounded-2xl border border-line bg-white/[0.02] p-4 text-sm">
        <div className="font-semibold">1. 회사 로그인 서비스에 Audest 를 앱으로 등록해 주세요</div>
        <p className="mt-1 text-muted">앱 종류는 &quot;웹 애플리케이션 (OpenID Connect)&quot;, 돌아올 주소(Redirect URI)는 아래 주소예요.</p>
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="min-w-0 flex-1 truncate">{d.data.callbackUrl}</span><Copy text={d.data.callbackUrl} /></div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Issuer 주소" hint={<span>{PRESETS.map(([n, u]) => <button key={n} type="button" className="mr-2 underline" onClick={() => setF({ ...f, issuer: u })}>{n}</button>)}</span>}>
          <Input value={f.issuer} onChange={(e) => setF({ ...f, issuer: e.target.value })} placeholder="https://accounts.google.com" disabled={!canEdit} />
        </Field>
        <Field label="회사 이메일 도메인"><Input value={f.emailDomain} onChange={(e) => setF({ ...f, emailDomain: e.target.value })} placeholder="company.co.kr" disabled={!canEdit} /></Field>
        <Field label="Client ID"><Input value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })} disabled={!canEdit} /></Field>
        <Field label="Client Secret" hint={s ? "바꿀 때만 적어 주세요." : undefined}><Input type="password" value={f.clientSecret} onChange={(e) => setF({ ...f, clientSecret: e.target.value })} placeholder={s ? "••••••••" : ""} disabled={!canEdit} /></Field>
      </div>
      {canEdit && <Button className="mt-3" loading={busy === "save"} disabled={!f.issuer || !f.clientId || !f.emailDomain} onClick={() => run("save", async () => { await api(`/api/workspaces/${workspaceId}/sso`, { method: "PUT", body: { ...f, clientSecret: f.clientSecret || undefined } }); setF({ ...f, clientSecret: "" }); await d.reload(); }, "SSO 설정을 저장했어요.")}>저장</Button>}

      {s && (
        <div className="mt-6 space-y-4 border-t border-line pt-5 text-sm">
          <div>
            <div className="font-semibold">2. 회사 도메인 확인</div>
            <p className="mt-1 text-muted">회사 도메인의 DNS 에 아래 TXT 레코드를 넣은 뒤 확인을 눌러 주세요.</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="text-muted">이름</span><span className="min-w-0 flex-1 truncate">{s.txtName}</span><Copy text={s.txtName} /></div>
              <div className="flex items-center gap-2 rounded-xl bg-black/30 px-3 py-2 font-mono text-xs"><span className="text-muted">값</span><span className="min-w-0 flex-1 truncate">{s.txtValue}</span><Copy text={s.txtValue} /></div>
            </div>
            {canEdit && !s.verified && <Button className="mt-2" variant="ghost" loading={busy === "verify"} onClick={() => run("verify", async () => { await api(`/api/workspaces/${workspaceId}/sso`, { method: "POST" }); await d.reload(); }, "회사 도메인을 확인했어요.")}>확인하기</Button>}
          </div>
          <div>
            <div className="font-semibold">3. 켜기</div>
            <div className="mt-2"><Toggle checked={s.enabled} onChange={(v) => void run("on", async () => { await api(`/api/workspaces/${workspaceId}/sso`, { method: "PATCH", body: { enabled: v } }); await d.reload(); }, v ? "SSO 를 켰어요. 로그인 화면의 '회사 계정(SSO)' 으로 들어올 수 있어요." : "SSO 를 껐어요.")} label={`@${s.emailDomain} 직원이 회사 계정으로 로그인`} /></div>
          </div>
        </div>
      )}
    </section>
  );
}
