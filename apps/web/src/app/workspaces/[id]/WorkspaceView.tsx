"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, dt } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, Input, Loading, useApi, useAction, cx, ask, Badge, Toggle } from "@/components/ui";
import { SsoSettings } from "./SsoSettings";
import { Apps } from "./Apps";
import { Hooks } from "./Hooks";
import { Locked } from "./Locked";

type Role = "OWNER" | "ADMIN" | "MEMBER" | "BILLING" | "VIEWER";
type Detail = {
  id: string; name: string; slug: string; plan: string; role: Role;
  policy: { ipAllowlist: string[]; require2fa: boolean; ssoEnforced: boolean };
  members: { id: string; name: string; email: string | null; role: Role; totp: boolean; joinedAt: string }[];
  invites: { id: string; email: string; role: Role; expiresAt: string }[];
  servers: { id: string; name: string; category: string; status: string; ownerId: string; expiresAt: string }[];
  zones: { id: string; name: string; status: string }[];
};
type Srv = { id: string; name: string; owner: boolean; workspaceId: string | null };
type Log = { id: string; action: string; target: string | null; meta: Record<string, unknown> | null; ip: string | null; createdAt: string; actor: string | null };

const ROLE: Record<Role, string> = { OWNER: "소유자", ADMIN: "관리자", MEMBER: "멤버", BILLING: "결제 담당", VIEWER: "보기만" };
const ROLE_DESC: Record<Role, string> = {
  OWNER: "모든 것 (워크스페이스 · 소유권 포함)", ADMIN: "멤버 · 서버 · 도메인 · 보안 정책 관리", MEMBER: "서버 켜기 · 끄기 · 파일 · 배포 관리",
  BILLING: "결제 · 연장, 서버는 보기만", VIEWER: "보기만",
};
const RANK: Record<Role, number> = { OWNER: 5, ADMIN: 4, MEMBER: 3, BILLING: 2, VIEWER: 1 };
const ACTION: Record<string, string> = {
  "workspace.created": "워크스페이스를 만들었어요", "workspace.renamed": "이름을 바꿨어요", "member.invited": "멤버를 초대했어요", "member.joined": "멤버가 들어왔어요",
  "member.role": "역할을 바꿨어요", "member.removed": "멤버를 내보냈어요", "member.left": "멤버가 나갔어요", "owner.transferred": "소유권을 넘겼어요",
  "invite.canceled": "초대를 취소했어요", "server.added": "서버를 넣었어요", "server.removed": "서버를 뺐어요", "policy.updated": "보안 정책을 바꿨어요",
  "app.created": "서비스를 만들었어요", "app.updated": "서비스 설정을 바꿨어요", "app.deleted": "서비스를 지웠어요", "app.secret": "비밀 키를 새로 만들었어요", "app.user": "서비스 역할을 바꿨어요",
  "webhook.added": "기록 웹훅을 넣었어요", "webhook.removed": "기록 웹훅을 지웠어요", "member.signed_out": "멤버를 로그아웃시켰어요", "plan.changed": "요금제가 바뀌었어요",
  "zone.nameservers": "네임서버를 바꿨어요", "zone.locked": "도메인을 잠갔어요", "zone.unlocked": "도메인 잠금을 풀었어요", "zone.transfer_lock": "이전 잠금을 바꿨어요", "zone.transfer_code": "도메인 인증 코드를 요청했어요", "zone.dnssec": "DNSSEC 를 바꿨어요", "zone.dns_import": "DNS 파일을 넣었어요",
  "sso.updated": "SSO 설정을 바꿨어요", "sso.verified": "회사 도메인을 확인했어요", "sso.login": "SSO 로 로그인했어요", "zone.added": "도메인을 넣었어요",
};
type Tab = "members" | "servers" | "apps" | "security" | "audit";

export function WorkspaceView({ id }: { id: string }) {
  const d = useApi<Detail>(`/api/workspaces/${id}`);
  const [tab, setTab] = useState<Tab>("members");
  if (!d.data) return <Loading error={d.error} />;
  const w = d.data;
  const admin = RANK[w.role] >= RANK.ADMIN, biz = w.plan === "ENTERPRISE";
  const tabs: [Tab, string][] = [["members", "멤버"], ["servers", "서버 · 도메인"], ...(admin ? [["apps", "서비스 로그인"], ["security", "보안"], ["audit", "감사 기록"]] as [Tab, string][] : [])];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/20 text-2xl font-black text-[#c4b5fd]">{w.name.slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-2xl font-extrabold">{w.name}<Badge tone={biz ? "brand" : "muted"}>{biz ? "기업" : "팀"}</Badge></div>
          <div className="text-sm text-muted">내 역할: {ROLE[w.role]} · 멤버 {w.members.length}명 · 서버 {w.servers.length}개 · 도메인 {w.zones.length}개</div>
        </div>
        <div className="flex rounded-full border border-line bg-white/[0.03] p-1 text-sm">
          {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cx("rounded-full px-4 py-2 font-semibold transition", tab === k ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{l}</button>)}
        </div>
      </div>
      <div key={tab} className="tab-in-r space-y-5">
        {tab === "members" && <Members w={w} reload={d.reload} />}
        {tab === "servers" && <Servers w={w} reload={d.reload} />}
        {tab === "security" && <><Policy w={w} reload={d.reload} />{biz ? <SsoSettings workspaceId={w.id} canEdit={admin} /> : <Locked title="회사 SSO와 접속 IP 제한" text="직원이 회사 계정으로 로그인하게 하고, 정해진 IP에서만 서버를 관리하게 할 수 있어요." />}</>}
        {tab === "apps" && <Apps workspaceId={w.id} />}
        {tab === "audit" && <>{biz ? <Hooks workspaceId={w.id} /> : <Locked title="감사 기록 내보내기" text="기록을 1년 동안 보관하고, CSV로 받거나 회사의 보안 시스템으로 보낼 수 있어요." />}<Audit id={w.id} /></>}
      </div>
    </div>
  );
}

function Box({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return <section className="rounded-3xl border border-line bg-white/[0.02] p-6"><h2 className="text-lg font-bold">{title}</h2>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}<div className="mt-5">{children}</div></section>;
}

function Members({ w, reload }: { w: Detail; reload: () => Promise<unknown> }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("MEMBER");
  const admin = RANK[w.role] >= RANK.ADMIN;
  return (
    <>
      {admin && (
        <Box title="멤버 초대" sub="초대 메일의 링크로 들어와요. 가입하지 않은 사람은 가입한 뒤 들어올 수 있어요.">
          <div className="flex flex-wrap gap-2">
            <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="이메일" type="email" className="min-w-[220px] flex-1" />
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} className="rounded-xl border border-line bg-[#0d0f18] px-3 text-sm">
              {(["ADMIN", "MEMBER", "BILLING", "VIEWER"] as Role[]).filter((r) => r !== "ADMIN" || w.role === "OWNER").map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
            </select>
            <Button loading={busy === "inv"} disabled={!email.includes("@")} onClick={() => run("inv", async () => { await api(`/api/workspaces/${w.id}/invites`, { body: { email, role } }); setEmail(""); await reload(); }, "초대 메일을 보냈어요.")}>초대</Button>
          </div>
          <p className="mt-2 text-xs text-muted">{ROLE[role]}: {ROLE_DESC[role]}</p>
          {w.invites.length > 0 && (
            <ul className="mt-4 space-y-2">
              {w.invites.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm">
                  <span>{i.email} · {ROLE[i.role]} <span className="text-xs text-muted">({dt(i.expiresAt)}까지)</span></span>
                  <button className="text-xs text-muted hover:text-white" onClick={() => run(`ci${i.id}`, async () => { await api(`/api/workspaces/${w.id}/invites`, { method: "DELETE", body: { inviteId: i.id } }); await reload(); }, "초대를 취소했어요.")}>취소</button>
                </li>
              ))}
            </ul>
          )}
        </Box>
      )}
      <Box title={`멤버 ${w.members.length}명`}>
        <ul className="stagger divide-y divide-line">
          {w.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-sm font-bold">{m.name.slice(0, 1)}</span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">{m.name} {!m.totp && w.policy.require2fa && <Badge tone="warn">2단계 인증 꺼짐</Badge>}</span><span className="text-xs text-muted">{m.email ?? ""}</span></span>
              {admin && m.role !== "OWNER" ? (
                <select value={m.role} onChange={(e) => void (async () => {
                  const next = e.target.value as Role;
                  if (next === "OWNER" && !(await ask.confirm(`${m.name}님에게 소유권을 넘길까요? 나는 관리자가 돼요.`))) return;
                  await run(`r${m.id}`, async () => { await api(`/api/workspaces/${w.id}/members`, { method: "PATCH", body: { userId: m.id, role: next } }); await reload(); }, "역할을 바꿨어요.");
                })()} className="rounded-lg border border-line bg-[#0d0f18] px-2 py-1 text-sm">
                  {(Object.keys(ROLE) as Role[]).filter((r) => r !== "OWNER" || w.role === "OWNER").map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
                </select>
              ) : <Badge tone={m.role === "OWNER" ? "brand" : "muted"}>{ROLE[m.role]}</Badge>}
              {admin && w.plan === "ENTERPRISE" && <button className="text-xs text-muted hover:text-white" onClick={() => void (async () => { if (await ask.confirm(`${m.name}님을 모든 기기에서 로그아웃시킬까요?`, { ok: "로그아웃" })) await run(`o${m.id}`, async () => { await api(`/api/workspaces/${w.id}/members`, { body: { userId: m.id } }); }, "모든 기기에서 로그아웃시켰어요."); })()}>로그아웃시키기</button>}
              {admin && m.role !== "OWNER" && (
                <button className="text-xs text-muted hover:text-bad" onClick={() => void (async () => {
                  if (!(await ask.confirm(`${m.name}님을 워크스페이스에서 내보낼까요?`))) return;
                  await run(`x${m.id}`, async () => { await api(`/api/workspaces/${w.id}/members`, { method: "DELETE", body: { userId: m.id } }); await reload(); }, "내보냈어요.");
                })()}>내보내기</button>
              )}
            </li>
          ))}
        </ul>
        {w.role !== "OWNER" && (
          <button className="mt-4 text-sm text-muted hover:text-bad" onClick={() => void (async () => {
            if (!(await ask.confirm("이 워크스페이스에서 나갈까요?"))) return;
            const meId = (await api<{ id: string }>("/api/me")).id;
            await run("leave", async () => { await api(`/api/workspaces/${w.id}/members`, { method: "DELETE", body: { userId: meId } }); navTo(router, "/workspaces"); }, "나갔어요.");
          })()}>워크스페이스 나가기</button>
        )}
      </Box>
    </>
  );
}

function Servers({ w, reload }: { w: Detail; reload: () => Promise<unknown> }) {
  const mine = useApi<Srv[]>("/api/servers");
  const { busy, run } = useAction();
  const movable = (mine.data ?? []).filter((s) => s.owner && s.workspaceId !== w.id);
  const canAdd = RANK[w.role] >= RANK.MEMBER;
  return (
    <>
      <Box title="워크스페이스 서버" sub="워크스페이스 멤버는 역할대로 이 서버들을 관리할 수 있어요.">
        {w.servers.length === 0 ? <p className="text-sm text-muted">아직 없어요.</p> : (
          <ul className="stagger grid gap-2 sm:grid-cols-2">
            {w.servers.map((s) => (
              <li key={s.id}><Link href={`/servers/${s.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 transition hover:border-accent/50"><span className="font-semibold">{s.name}</span><span className="text-xs text-muted">{s.category}</span></Link></li>
            ))}
          </ul>
        )}
        {canAdd && movable.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <div className="text-sm font-semibold">내 서버 넣기</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {movable.map((s) => (
                <Button key={s.id} size="sm" variant="ghost" loading={busy === s.id} onClick={() => run(s.id, async () => { await api(`/api/servers/${s.id}/workspace`, { body: { workspaceId: w.id } }); await Promise.all([reload(), mine.reload()]); }, `"${s.name}" 서버를 넣었어요.`)}>+ {s.name}</Button>
              ))}
            </div>
          </div>
        )}
      </Box>
      <Box title="워크스페이스 도메인" sub="도메인 화면에서 도메인을 이 워크스페이스로 옮길 수 있어요.">
        {w.zones.length === 0 ? <p className="text-sm text-muted">아직 없어요. 도메인 화면의 설정에서 이 워크스페이스를 고르면 여기에 나와요.</p> : (
          <ul className="grid gap-2 sm:grid-cols-2">{w.zones.map((z) => <li key={z.id}><a href={`/domains/${z.id}`} className="flex items-center justify-between rounded-xl border border-line px-4 py-3 transition hover:border-accent/50"><span className="font-semibold">{z.name}</span><Badge tone={z.status === "ACTIVE" ? "ok" : "warn"}>{z.status === "ACTIVE" ? "사용 중" : "연결 대기"}</Badge></a></li>)}</ul>
        )}
      </Box>
    </>
  );
}

function Policy({ w, reload }: { w: Detail; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [ips, setIps] = useState(w.policy.ipAllowlist.join("\n"));
  const save = (body: Record<string, unknown>, msg: string) => run("pol", async () => { await api(`/api/workspaces/${w.id}/policy`, { method: "PATCH", body }); await reload(); }, msg);
  return (
    <Box title="보안 정책" sub="워크스페이스 서버를 관리할 때 적용돼요. 바꾼 내용은 감사 기록에 남아요.">
      <div className="space-y-5">
        <Toggle checked={w.policy.require2fa} onChange={(v) => void save({ require2fa: v }, v ? "2단계 인증을 필수로 했어요." : "2단계 인증 필수를 껐어요.")} label="2단계 인증(또는 패스키 · 인증서) 필수" />
        {w.plan === "ENTERPRISE" && <>
        <Toggle checked={w.policy.ssoEnforced} onChange={(v) => void save({ ssoEnforced: v }, v ? "회사 이메일은 SSO 로만 로그인해요." : "SSO 필수를 껐어요.")} label="회사 이메일은 SSO 로만 로그인" />
        <div>
          <div className="text-sm font-semibold">IP 허용 목록</div>
          <p className="mt-1 text-xs text-muted">한 줄에 하나씩 적어요 (예: 203.0.113.10, 203.0.113.0/24). 비워 두면 어디서든 관리할 수 있어요.</p>
          <textarea value={ips} onChange={(e) => setIps(e.target.value)} rows={4} className="mt-2 w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 font-mono text-sm outline-none focus:border-accent" />
          <Button className="mt-2" loading={busy === "pol"} onClick={() => void save({ ipAllowlist: ips.split(/\s+/).filter(Boolean) }, "IP 허용 목록을 저장했어요.")}>저장</Button>
        </div>
        </>}
      </div>
    </Box>
  );
}

function Audit({ id }: { id: string }) {
  const list = useApi<Log[]>(`/api/workspaces/${id}/audit`);
  if (!list.data) return <Loading error={list.error} />;
  return (
    <Box title="감사 기록" sub="최근 200개까지 보여요.">
      {list.data.length === 0 ? <p className="text-sm text-muted">아직 없어요.</p> : (
        <ul className="divide-y divide-line text-sm">
          {list.data.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="w-36 shrink-0 text-xs text-muted">{dt(l.createdAt)}</span>
              <span className="font-semibold">{l.actor ?? "시스템"}</span>
              <span>{ACTION[l.action] ?? l.action}</span>
              {l.target && <span className="truncate text-xs text-muted">{String(l.meta?.name ?? l.target)}</span>}
              {l.ip && <span className="ml-auto font-mono text-xs text-muted">{l.ip}</span>}
            </li>
          ))}
        </ul>
      )}
    </Box>
  );
}

