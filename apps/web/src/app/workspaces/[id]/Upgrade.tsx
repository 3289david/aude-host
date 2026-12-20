"use client";
import { useState } from "react";
import { Modal } from "@/components/ui";

const FEATURES: [string, string][] = [
  ["회사 SSO", "직원이 회사 계정으로 로그인해요."],
  ["접속 IP 제한", "정해진 IP에서만 서버를 관리해요."],
  ["Audest Identity", "사내 서비스에 로그인을 붙여요."],
  ["감사 기록 1년 보관", "CSV로 받거나 보안 시스템으로 보내요."],
  ["멤버 로그아웃", "회사 직원을 모든 기기에서 로그아웃시켜요."],
];

/** 팀 워크스페이스를 기업으로 올리는 버튼 하나 */
export function Upgrade() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="rounded-full border border-accent/50 bg-accent/15 px-4 py-2 text-sm font-semibold text-[#c4b5fd] transition hover:bg-accent/25">기업으로 업그레이드</button>
      <Modal open={open} onClose={() => setOpen(false)} title="기업으로 업그레이드">
        <p className="text-sm text-muted">서버와 멤버는 그대로 두고 아래 기능이 켜져요.</p>
        <ul className="mt-4 space-y-2">
          {FEATURES.map(([t, d]) => <li key={t} className="rounded-2xl border border-line bg-white/[0.02] px-4 py-3"><div className="text-sm font-bold">{t}</div><div className="text-xs text-muted">{d}</div></li>)}
        </ul>
        <a href="/about/business#contact" target="_blank" rel="noopener" className="mt-5 block rounded-full bg-white px-5 py-2.5 text-center text-sm font-bold text-[#05060a] transition hover:-translate-y-px">도입 문의하기</a>
      </Modal>
    </>
  );
}
