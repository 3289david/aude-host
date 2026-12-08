"use client";
import { navTo } from "@/components/TopLoader";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Card, Input, useAction, ask } from "@/components/ui";
import { REINSTALLED } from "../AutoSetup";
import type { TabProps } from "../types";

export function Danger({ s }: TabProps) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [email, setEmail] = useState("");
  const [confirmName, setConfirmName] = useState("");
  return (
    <div className="space-y-5">
      <Card title="재설치">
        <p className="text-sm text-muted">서버 템플릿의 설치 스크립트를 다시 실행합니다. 파일이 덮어써질 수 있으니 먼저 백업하세요.</p>
        <Button variant="danger" className="mt-3" loading={busy === "re"} onClick={async () => { if (await ask.confirm("재설치할까요?")) void run("re", async () => { await api(`/api/servers/${s.id}/reinstall`, { method: "POST" }); localStorage.setItem(REINSTALLED(s.id), "1"); }, "재설치를 시작했습니다."); }}>재설치</Button>
      </Card>
      {s.role === "OWNER" && !s.isStaff && (
        <Card title="소유권 이전">
          <p className="text-sm text-muted">받는 사람이 메일의 링크로 수락하면 이전됩니다. 이전 후 당신은 관리자(ADMIN)로 남습니다.</p>
          <div className="mt-3 flex gap-2"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="받는 사람 이메일" className="max-w-sm" /><Button variant="danger" disabled={!email} loading={busy === "tr"} onClick={() => run("tr", async () => { await api(`/api/servers/${s.id}/transfer`, { body: { email } }); setEmail(""); }, "이전 요청 메일을 보냈습니다.")}>이전 요청</Button></div>
        </Card>
      )}
      <Card title="서버 삭제">
        <p className="text-sm text-bad">서버와 모든 파일, 백업, 도메인이 영구 삭제되며 되돌릴 수 없습니다. 남은 기간은 환불되지 않습니다.</p>
        <div className="mt-3 flex gap-2"><Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={`확인을 위해 "${s.name}" 입력`} className="max-w-sm" /><Button variant="danger" disabled={confirmName !== s.name} loading={busy === "del"} onClick={() => run("del", async () => { await api(`/api/servers/${s.id}`, { method: "DELETE", body: { confirm: confirmName } }); navTo(router, "/dashboard"); }, "삭제했습니다.")}>영구 삭제</Button></div>
      </Card>
    </div>
  );
}
