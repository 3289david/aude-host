"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Assistant } from "@/app/dashboard/Assistant";

/** 어느 화면에서나 AI 를 여는 버튼 + 옆 창 (Ctrl+J). 지금 보는 서버 · 도메인을 저절로 붙인다 */
export function AiPanel() {
  const path = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  // 워크스페이스 홈은 이미 채팅이라 버튼을 숨긴다
  const home = /^\/workspaces\/[^/]+$/.test(path);
  const sv = /^\/servers\/([^/]+)/.exec(path)?.[1], dm = /^\/domains\/([0-9a-f-]{36})/.exec(path)?.[1];
  const attach = sv ? { kind: "server" as const, id: sv } : dm ? { kind: "domain" as const, id: dm } : null;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") { e.preventDefault(); setOpen((o) => !o); } if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => { setOpen(false); }, [path]);
  if (home) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="AI 에게 맡기기 (Ctrl+J)" className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-semibold transition hover:border-white/40">
        <span className="text-[#c4b5fd]">✦</span>AI
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button type="button" aria-label="닫기" onClick={() => setOpen(false)} className="absolute inset-0 hidden bg-black/40 md:block" />
          <aside className="pop-in relative flex h-[100dvh] w-full flex-col border-l border-line bg-bg p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl md:w-[440px] lg:w-[480px]">
            <div className="mb-2 flex shrink-0 items-center justify-between">
              <b className="text-sm">AI</b>
              <button type="button" onClick={() => setOpen(false)} aria-label="닫기" className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-white/[0.06] hover:text-white">×</button>
            </div>
            <div className="min-h-0 flex-1"><Assistant variant="panel" attach={attach} /></div>
          </aside>
        </div>
      )}
    </>
  );
}
