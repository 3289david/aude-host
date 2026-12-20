"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button, Modal, useAction } from "@/components/ui";

const FEATURES: [string, string][] = [
  ["회사 SSO", "OpenID Connect · SAML 2.0 으로 회사 계정 로그인. 그룹에 맞춰 역할도 정해져요."],
  ["자동 계정 관리 (SCIM)", "Okta · Entra ID 에서 직원을 넣고 빼면 바로 반영돼요."],
  ["접속 IP 제한", "정해진 IP에서만 서버를 관리해요."],
  ["세션 정책", "로그인 유지 시간과 자동 로그아웃을 정해요."],
  ["Audest Identity", "사내 서비스에 Audest 로그인을 붙여요."],
  ["감사 기록 1년 보관", "CSV로 받거나 보안 시스템으로 바로 보내요."],
];

/** 기업 기능: 14일 무료 체험 · 도입 문의 */
export function Upgrade({ workspaceId, trialUsed, trialLeft }: { workspaceId: string; trialUsed: boolean; trialLeft: number | null }) {
  const [open, setOpen] = useState(false);
  const { busy, run } = useAction();
  const onTrial = trialLeft !== null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="rounded-full border border-accent/50 bg-accent/15 px-4 py-2 text-sm font-semibold text-[#c4b5fd] transition hover:bg-accent/25">{onTrial ? "기업 기능 계속 쓰기" : "기업으로 업그레이드"}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={onTrial ? "기업 기능 계속 쓰기" : "기업으로 업그레이드"}>
        <p className="text-sm text-muted">{onTrial ? `체험이 ${trialLeft}일 남았어요. 계약하면 설정을 그대로 두고 이어서 써요.` : "서버와 멤버는 그대로 두고 아래 기능이 켜져요."}</p>
        <ul className="mt-4 space-y-2">
          {FEATURES.map(([t, d]) => <li key={t} className="rounded-2xl border border-line bg-white/[0.02] px-4 py-3"><div className="text-sm font-bold">{t}</div><div className="text-xs text-muted">{d}</div></li>)}
        </ul>
        <div className="mt-5 space-y-2">
          {!onTrial && !trialUsed && <Button className="w-full" loading={busy === "trial"} onClick={() => run("trial", async () => { await api(`/api/workspaces/${workspaceId}/trial`, { method: "POST" }); location.reload(); }, "기업 기능 체험을 시작했어요.")}>14일 무료로 써 보기</Button>}
          <a href="/about/business#contact" target="_blank" rel="noopener" className="block rounded-full border border-line px-5 py-2.5 text-center text-sm font-bold transition hover:bg-white/5">도입 문의하기</a>
        </div>
      </Modal>
    </>
  );
}
