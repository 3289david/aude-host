"use client";
import { useState } from "react";
import { api, dt } from "@/lib/api";
import { Button, Card, Input, Select, Table, Loading, useApi, useAction, Badge, ask, Modal } from "@/components/ui";
import type { TabProps } from "../types";

type D = { members: { id: string; role: string; userId: string; name: string; email: string }[]; invites: { id: string; email: string; role: string; expiresAt: string }[] };
const ROLES = ["ADMIN", "MODERATOR", "DEVELOPER", "VIEWER"];
const ROLE_KO: Record<string, string> = { OWNER: "주인", ADMIN: "관리자", MODERATOR: "운영자", DEVELOPER: "개발자", VIEWER: "보기만" };
const DESC: Record<string, string> = { OWNER: "모든 권한", ADMIN: "결제/삭제 외 모든 관리", MODERATOR: "콘솔, 전원, 플레이어 관리", DEVELOPER: "파일, 배포, 시작 설정, 플러그인", VIEWER: "보기, 콘솔 읽기" };

export function Team({ s }: TabProps) {
  const d = useApi<D>(`/api/servers/${s.id}/members`);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("DEVELOPER"), [win, setWin] = useState(false);
  const { busy, run } = useAction();
  const can = s.permissions.members;
  if (!d.data) return <Loading error={d.error} />;
  return (
    <div className="space-y-5">
      {can && <Modal open={win} onClose={() => setWin(false)} title="멤버 초대"><div className="flex flex-wrap gap-2"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@example.com" className="max-w-xs" /><Select value={role} onChange={(e) => setRole(e.target.value)} className="max-w-40">{ROLES.map((r) => <option key={r} value={r}>{ROLE_KO[r]}</option>)}</Select><Button disabled={!email} loading={busy === "inv"} onClick={() => run("inv", async () => { await api(`/api/servers/${s.id}/members`, { body: { email, role } }); setEmail(""); await d.reload(); }, "초대 메일을 보냈어요.")}>초대</Button></div><p className="mt-2 text-xs text-muted">{DESC[role]}</p></Modal>}
      <Card title="멤버" actions={can && <Button size="sm" onClick={() => setWin(true)}>초대하기</Button>}>
        <Table head={["이름", "이메일", "역할", ""]} rows={d.data.members.map((m) => [m.name, m.email,
          can && m.role !== "OWNER" ? <Select key="r" value={m.role} className="!py-1 text-xs" onChange={(e) => run("role", async () => { await api(`/api/servers/${s.id}/members/${m.id}`, { method: "PATCH", body: { role: e.target.value } }); await d.reload(); }, "역할을 바꿨어요.")}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_KO[r]}</option>)}</Select> : <Badge key="r" tone={m.role === "OWNER" ? "brand" : "muted"}>{ROLE_KO[m.role] ?? m.role}</Badge>,
          can && m.role !== "OWNER" ? <button key="x" className="text-xs text-bad" onClick={async () => { if (await ask.confirm(`${m.name} 님을 제거할까요?`)) void run("rm", async () => { await api(`/api/servers/${s.id}/members/${m.id}`, { method: "DELETE" }); await d.reload(); }); }}>제거</button> : "",
        ])} />
      </Card>
      {d.data.invites.length > 0 && <Card title="대기 중인 초대"><Table head={["이메일", "역할", "만료", ""]} rows={d.data.invites.map((i) => [i.email, ROLE_KO[i.role] ?? i.role, dt(i.expiresAt), can ? <button key="x" className="text-xs text-bad" onClick={() => run("c", async () => { await api(`/api/servers/${s.id}/members/${i.id}`, { method: "DELETE" }); await d.reload(); })}>취소</button> : ""])} /></Card>}
    </div>
  );
}
