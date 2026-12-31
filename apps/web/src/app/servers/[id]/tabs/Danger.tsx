"use client";
import { navTo } from "@/components/TopLoader";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { Fold, Folds } from "@/components/Fold";
import { Button, Input, useAction, ask } from "@/components/ui";
import { REINSTALLED } from "../AutoSetup";
import { noun, josa, type TabProps } from "../types";

export function Danger({ s }: TabProps) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [email, setEmail] = useState("");
  const [confirmName, setConfirmName] = useState("");
  return (
    <Folds>
      <Fold title="재설치" sub="처음 설치를 다시 해요." button="재설치">
        <p className="text-sm text-muted">처음 설치를 다시 해요. 파일이 덮어써질 수 있으니 먼저 백업하세요.</p>
        <Button variant="danger" className="mt-3" loading={busy === "re"} onClick={async () => { if (await ask.confirm("재설치할까요?")) void run("re", async () => { await api(`/api/servers/${s.id}/reinstall`, { method: "POST" }); localStorage.setItem(REINSTALLED(s.id), "1"); }, "재설치를 시작했어요."); }}>재설치</Button>
      </Fold>
      {s.role === "OWNER" && !s.isStaff && (
        <Fold title="소유권 이전" sub={`다른 사람에게 ${josa(noun(s), "을/를")} 넘겨요.`} button="넘기기">
          <p className="text-sm text-muted">받는 사람이 메일의 링크로 수락하면 넘어가요. 넘긴 뒤에도 관리자로 남아요.</p>
          <div className="mt-3 flex gap-2"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="받는 사람 이메일" className="max-w-sm" /><Button variant="danger" disabled={!email} loading={busy === "tr"} onClick={() => run("tr", async () => { await api(`/api/servers/${s.id}/transfer`, { body: { email } }); setEmail(""); }, "이전 요청 메일을 보냈어요.")}>이전 요청</Button></div>
        </Fold>
      )}
      <Fold title={`${noun(s)} 삭제`} sub="되돌릴 수 없어요." button="삭제">
        <p className="text-sm text-bad">{noun(s) === "봇" ? "봇과" : `${noun(s)}와`} 모든 파일, 백업, 주소가 영구 삭제되며 되돌릴 수 없어요. 남은 기간은 환불되지 않아요.</p>
        <div className="mt-3 flex gap-2"><Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={`확인을 위해 "${s.name}" 입력`} className="max-w-sm" /><Button variant="danger" disabled={confirmName !== s.name} loading={busy === "del"} onClick={() => run("del", async () => { await api(`/api/servers/${s.id}`, { method: "DELETE", body: { confirm: confirmName } }); navTo(router, "/dashboard"); }, "삭제했어요.")}>영구 삭제</Button></div>
      </Fold>
    </Folds>
  );
}
