"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, dt } from "@/lib/api";
import { navTo } from "@/components/TopLoader";
import { Button, Input, Loading, Modal, useApi, useAction, cx, ask, Badge, Toggle, Select } from "@/components/ui";
import { SsoSettings } from "./SsoSettings";
import { Apps } from "./Apps";
import { Hooks } from "./Hooks";
import { Upgrade } from "./Upgrade";
import { Scim } from "./Scim";
import { Assistant } from "@/app/dashboard/Assistant";
import { ACTION } from "./labels";
import { AuditLog } from "./AuditLog";
import { Tokens } from "./Tokens";
import { AccessReport } from "./AccessReport";

type Role = "OWNER" | "ADMIN" | "MEMBER" | "BILLING" | "VIEWER";
type Detail = {
  id: string; name: string; slug: string; plan: string; personal: boolean; role: Role;
  policy: { ipAllowlist: string[]; require2fa: boolean; ssoEnforced: boolean; sessionMaxHours: number | null; sessionIdleMinutes: number | null; securityAlerts: boolean };
  trial: { endsAt: string | null; used: boolean };
  members: { id: string; name: string; email: string | null; role: Role; totp: boolean; joinedAt: string; scim: boolean }[];
  invites: { id: string; email: string; role: Role; expiresAt: string }[];
  servers: { id: string; name: string; category: string; status: string; ownerId: string; expiresAt: string }[];
  zones: { id: string; name: string; status: string }[];
};
type Srv = { id: string; name: string; owner: boolean; workspaceId: string | null };

const ROLE: Record<Role, string> = { OWNER: "소유자", ADMIN: "관리자", MEMBER: "멤버", BILLING: "결제 담당", VIEWER: "보기만" };
const ROLE_DESC: Record<Role, string> = {
  OWNER: "모든 것 (워크스페이스 · 소유권 포함)", ADMIN: "멤버 · 서버 · 도메인 · 보안 정책 관리", MEMBER: "서버 켜기 · 끄기 · 파일 · 배포 관리",
  BILLING: "결제 · 연장, 서버는 보기만", VIEWER: "보기만",
};
const RANK: Record<Role, number> = { OWNER: 5, ADMIN: 4, MEMBER: 3, BILLING: 2, VIEWER: 1 };
type Tab = "members" | "servers" | "apps" | "api" | "security" | "audit";

export function WorkspaceView({ id }: { id: string }) {
  const d = useApi<Detail>(`/api/workspaces/${id}`);
  const [tab, setTab] = useState<Tab>(useSearchParams().get("tab") === "settings" ? "members" : "servers");
  if (!d.data) return <Loading error={d.error} />;
  const w = d.data;
  const admin = RANK[w.role] >= RANK.ADMIN, biz = w.plan === "ENTERPRISE";
  const shown = w.personal ? "servers" : tab;
  const trialLeft = biz && w.trial.endsAt ? Math.max(0, Math.ceil((new Date(w.trial.endsAt).getTime() - Date.now()) / 86400_000)) : null;
  const tabs: [Tab, string][] = [["servers", "홈"], ...(w.personal ? [] : [["members", "멤버"]] as [Tab, string][]), ...(admin && !w.personal ? [...(biz ? [["apps", "서비스 로그인"], ["api", "API"]] as [Tab, string][] : []), ["security", "보안"], ["audit", "감사 기록"]] as [Tab, string][] : [])];
  // 개인용은 AI 채팅만 보인다
  if (w.personal) return <Assistant />;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-accent/20 text-2xl font-black text-[#c4b5fd]">{w.name.slice(0, 1)}</span>
        <div className="min-w-[14rem] flex-1">
          <div className="flex flex-wrap items-center gap-2 text-2xl font-extrabold"><span className="break-all">{w.name}</span><Badge tone={biz ? "brand" : "muted"}>{trialLeft !== null ? `기업 체험 ${trialLeft}일 남음` : biz ? "기업" : w.personal ? "나만" : "팀"}</Badge></div>
          <div className="text-sm text-muted">{!w.personal && `내 역할: ${ROLE[w.role]} · 멤버 ${w.members.length}명 · `}서버 {w.servers.length}개 · 도메인 {w.zones.length}개</div>
        </div>
        {admin && !w.personal && (!biz || trialLeft !== null) && <Upgrade workspaceId={w.id} trialUsed={w.trial.used} trialLeft={trialLeft} />}
        {!w.personal && <div className="no-bar flex max-w-full overflow-x-auto rounded-full border border-line bg-white/[0.03] p-1 text-sm">
          {tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cx("rounded-full px-4 py-2 font-semibold transition", tab === k ? "bg-white text-[#05060a]" : "text-muted hover:text-white")}>{l}</button>)}
        </div>}
      </div>
      <div key={shown} className="tab-in-r space-y-5">
        {shown === "members" && <>{biz && admin && <AccessReport workspaceId={w.id} />}<Members w={w} reload={d.reload} /></>}
        {tab === "api" && biz && <Tokens workspaceId={w.id} />}
        {shown === "servers" && <Assistant />}
        {tab === "security" && <><Policy w={w} reload={d.reload} />{biz && <><SsoSettings workspaceId={w.id} canEdit={admin} /><Scim workspaceId={w.id} /></>}</>}
        {tab === "apps" && biz && <Apps workspaceId={w.id} />}
        {tab === "audit" && <><AuditLog workspaceId={w.id} biz={biz} members={w.members} />{biz && <Hooks workspaceId={w.id} />}</>}
      </div>
    </div>
  );
}

function Box({ title, sub, actions, children }: { title: string; sub?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return <section className="rounded-3xl border border-line bg-white/[0.02] p-6"><div className="flex items-center justify-between gap-4"><h2 className="text-lg font-bold">{title}</h2>{actions}</div>{sub && <p className="mt-1 text-sm text-muted">{sub}</p>}<div className="mt-5">{children}</div></section>;
}

function Members({ w, reload }: { w: Detail; reload: () => Promise<unknown> }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("MEMBER"), [win, setWin] = useState(false);
  const admin = RANK[w.role] >= RANK.ADMIN;
  return (
    <>
      {admin && (
        <Modal open={win} onClose={() => setWin(false)} title="멤버 초대">
          <div className="flex flex-wrap gap-2">
            <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="이메일" type="email" className="min-w-[220px] flex-1" />
            <Select aria-label="역할" className="!w-32" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {(["ADMIN", "MEMBER", "BILLING", "VIEWER"] as Role[]).filter((r) => r !== "ADMIN" || w.role === "OWNER").map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
            </Select>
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
        </Modal>
      )}
      <Box title={`멤버 ${w.members.length}명`} actions={admin && <Button onClick={() => setWin(true)}>초대하기</Button>}>
        <ul className="stagger divide-y divide-line">
          {w.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-sm font-bold">{m.name.slice(0, 1)}</span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">{m.name} {m.scim && <Badge tone="muted">SCIM</Badge>} {!m.totp && w.policy.require2fa && <Badge tone="warn">2단계 인증 꺼짐</Badge>}</span><span className="text-xs text-muted">{m.email ?? ""}</span></span>
              {admin && m.role !== "OWNER" ? (
                <Select aria-label="역할" className="!w-32 !py-1.5" value={m.role} onChange={(e) => void (async () => {
                  const next = e.target.value as Role;
                  if (next === "OWNER" && !(await ask.confirm(`${m.name}님에게 소유권을 넘길까요? 나는 관리자가 돼요.`))) return;
                  await run(`r${m.id}`, async () => { await api(`/api/workspaces/${w.id}/members`, { method: "PATCH", body: { userId: m.id, role: next } }); await reload(); }, "역할을 바꿨어요.");
                })()}>
                  {(Object.keys(ROLE) as Role[]).filter((r) => r !== "OWNER" || w.role === "OWNER").map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
                </Select>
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

/** 첫 화면: 서버와 도메인으로 들어가는 문 */
function Servers({ w, reload }: { w: Detail; reload: () => Promise<unknown> }) {
  const mine = useApi<Srv[]>("/api/servers"), { busy, run } = useAction(), [win, setWin] = useState(false);
  const movable = RANK[w.role] >= RANK.MEMBER ? (mine.data ?? []).filter((s) => s.owner && (w.personal ? !!s.workspaceId : s.workspaceId !== w.id)) : [];
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        {([["서버", w.servers.length, "/dashboard", "/img/domains/server.webp"], ["도메인", w.zones.length, "/domains", "/img/domains/hero.webp"]] as const).map(([t, n, href, img]) => (
          <a key={t} href={href} className="group rounded-3xl border border-line bg-white/[0.02] p-6 transition hover:-translate-y-1 hover:border-accent/60">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={img} alt="" className="mx-auto h-44 object-contain transition duration-500 group-hover:scale-105" /><span className="mt-5 flex items-baseline justify-between"><span className="text-2xl font-extrabold">{t}</span><span className="text-muted">{n}개</span></span></a>))}
      </div>
      {movable.length > 0 && <button className="text-sm text-muted hover:text-white" onClick={() => setWin(true)}>다른 워크스페이스의 내 서버 옮겨 오기</button>}
      <Modal open={win} onClose={() => setWin(false)} title="서버 옮겨 오기"><ul className="divide-y divide-line">{movable.map((s) => <li key={s.id} className="flex items-center justify-between gap-4 py-3"><span className="min-w-0 truncate font-semibold">{s.name}</span><Button size="sm" variant="ghost" loading={busy === s.id} onClick={() => run(s.id, async () => { await api(`/api/servers/${s.id}/workspace`, { body: { workspaceId: w.id } }); await Promise.all([reload(), mine.reload()]); }, "옮겼어요.")}>옮기기</Button></li>)}{!movable.length && <li className="py-6 text-center text-sm text-muted">옮겨 올 서버가 없어요.</li>}</ul></Modal>
    </>
  );
}

const MAX_HOURS: [string, string][] = [["", "제한 없음"], ["8", "8시간"], ["12", "12시간"], ["24", "1일"], ["168", "7일"], ["720", "30일"]];
const IDLE_MIN: [string, string][] = [["", "제한 없음"], ["15", "15분"], ["30", "30분"], ["60", "1시간"], ["240", "4시간"], ["1440", "1일"]];

function Policy({ w, reload }: { w: Detail; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [ips, setIps] = useState(w.policy.ipAllowlist.join("\n"));
  const save = (body: Record<string, unknown>, msg: string) => run("pol", async () => { await api(`/api/workspaces/${w.id}/policy`, { method: "PATCH", body }); await reload(); }, msg);
  return (
    <Box title="보안 정책">
      <div className="space-y-5">
        <Toggle checked={w.policy.require2fa} onChange={(v) => void save({ require2fa: v }, v ? "2단계 인증을 필수로 했어요." : "2단계 인증 필수를 껐어요.")} label="2단계 인증(또는 패스키 · 인증서) 필수" />
        {w.plan === "ENTERPRISE" && <>
        <Toggle checked={w.policy.securityAlerts} onChange={(v) => void save({ securityAlerts: v }, v ? "중요한 변경을 메일로 알려 드려요." : "보안 알림 메일을 껐어요.")} label="중요한 변경을 소유자 · 관리자에게 메일로 알리기" />
        <Toggle checked={w.policy.ssoEnforced} onChange={(v) => void save({ ssoEnforced: v }, v ? "회사 이메일은 SSO 로만 로그인해요." : "SSO 필수를 껐어요.")} label="회사 이메일은 SSO 로만 로그인" />
        <div>
          <div className="text-sm font-semibold">IP 허용 목록</div>
          <p className="mt-1 text-xs text-muted">한 줄에 하나씩 적어요. 비우면 제한하지 않아요.</p>
          <textarea value={ips} onChange={(e) => setIps(e.target.value)} rows={4} className="mt-2 w-full rounded-2xl border border-line bg-white/[0.03] px-4 py-3 font-mono text-sm outline-none focus:border-accent" />
          <Button className="mt-2" loading={busy === "pol"} onClick={() => void save({ ipAllowlist: ips.split(/\s+/).filter(Boolean) }, "IP 허용 목록을 저장했어요.")}>저장</Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <div className="text-sm font-semibold">로그인 유지 시간</div>
            <Select aria-label="로그인 유지 시간" className="mt-2" value={String(w.policy.sessionMaxHours ?? "")} onChange={(e) => void save({ sessionMaxHours: e.target.value ? Number(e.target.value) : null }, "로그인 유지 시간을 바꿨어요.")}>
              {MAX_HOURS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}
            </Select>
          </div>
          <div>
            <div className="text-sm font-semibold">쓰지 않으면 자동 로그아웃</div>
            <Select aria-label="자동 로그아웃" className="mt-2" value={String(w.policy.sessionIdleMinutes ?? "")} onChange={(e) => void save({ sessionIdleMinutes: e.target.value ? Number(e.target.value) : null }, "자동 로그아웃 시간을 바꿨어요.")}>
              {IDLE_MIN.map(([v, l]) => <option key={l} value={v}>{l}</option>)}
            </Select>
          </div>
          <p className="text-xs text-muted sm:col-span-2">멤버의 모든 기기에 적용돼요. 여러 회사에 속한 멤버는 가장 짧은 시간을 따라요.</p>
        </div>
        </>}
      </div>
    </Box>
  );
}


