"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { navTo } from "./TopLoader";
import { api } from "@/lib/api";

type Item = { label: string; sub?: string; href: string; group: "서버" | "화면" };
type Srv = { id: string; name: string; category: string; status: string };

const PAGES: Item[] = [
  { label: "대시보드", href: "/dashboard", group: "화면" },
  { label: "내 서버", href: "/servers", group: "화면" },
  { label: "서버 주문", sub: "무료 서버 · 유료 서버", href: "/order", group: "화면" },
  { label: "S3 Storage", sub: "버킷과 파일", href: "/storage", group: "화면" },
  { label: "액세스 키", sub: "저장소에 프로그램 연결", href: "/storage/keys", group: "화면" },
  { label: "사이트", sub: "저장소 파일을 내 도메인으로", href: "/storage/sites", group: "화면" },
  { label: "워크스페이스 바꾸기", sub: "고르기 · 새로 만들기", href: "/workspaces", group: "화면" },
  { label: "포인트", sub: "충전 · 내역", href: "/points", group: "화면" },
  { label: "이벤트 · 쿠폰", href: "/event", group: "화면" },
  { label: "AI 서버 상담", href: "/advisor", group: "화면" },
  { label: "고객지원", sub: "채팅 · 문의", href: "/support", group: "화면" },
  { label: "서버 주소", sub: "무료 주소 · 웹사이트 연결", href: "/sites", group: "화면" },
  { label: "문자로 서버 관리", sub: "등록한 번호로 문자 보내기", href: "/phone", group: "화면" },
  { label: "계정", href: "/account", group: "화면" },
  { label: "보안", sub: "비밀번호 · 2단계 인증 · 패스키", href: "/account?tab=security", group: "화면" },
  { label: "알림", sub: "받을 메일 고르기", href: "/account?tab=alerts", group: "화면" },
  { label: "결제 내역", sub: "거래명세서 · 현금영수증", href: "/account?tab=pay", group: "화면" },
  { label: "API 토큰", href: "/account?tab=dev", group: "화면" },
];
const KIND: Record<string, string> = { MINECRAFT: "마인크래프트", DISCORD_BOT: "디스코드 봇", TELEGRAM_BOT: "텔레그램 봇", APP: "앱 · 웹", DATABASE: "데이터베이스", GAME: "게임", LAVALINK: "Lavalink", VOICE: "음성", GENERAL: "가상 컴퓨터" };

/** 한글 초성까지는 아니고, 띄어쓰기 · 대소문자 상관없이 포함되면 찾는다 */
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** Ctrl+K (맥은 ⌘K) 로 여는 빠른 이동: 내 서버 · 화면 이름을 적으면 바로 간다 */
export function QuickSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [servers, setServers] = useState<Srv[] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setQ(""); setSel(0);
    setTimeout(() => input.current?.focus(), 0);
    if (!servers) api<Srv[]>("/api/servers").then(setServers).catch(() => setServers([]));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useMemo(() => {
    const all: Item[] = [
      ...(servers ?? []).map((s) => ({ label: s.name, sub: KIND[s.category] ?? s.category, href: `/servers/${s.id}`, group: "서버" as const })),
      ...PAGES,
    ];
    const n = norm(q);
    return (n ? all.filter((i) => norm(`${i.label} ${i.sub ?? ""}`).includes(n)) : all).slice(0, 12);
  }, [q, servers]);

  const list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.children[sel]?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const go = (i?: Item) => { if (!i) return; setOpen(false); navTo(router, i.href); };

  const trigger = (
    <button type="button" onClick={() => setOpen(true)} aria-label="빠른 이동 열기"
      className="hidden items-center gap-2 rounded-full border border-line px-3 py-1.5 text-xs text-muted transition hover:border-white/30 hover:text-white md:flex">
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      빠른 이동 <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-sans text-[10px]">Ctrl K</kbd>
    </button>
  );
  if (!open || typeof document === "undefined") return trigger;

  return (
    <>
      {trigger}
      {createPortal(
        <div className="theme-dark backdrop-in fixed inset-0 z-[60] flex items-start justify-center bg-black/60 p-4 pt-[12vh] text-white backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="빠른 이동" className="modal-in w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_30px_100px_-20px_rgba(139,107,255,.45)]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-line px-4">
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input ref={input} aria-label="빠른 이동" value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} placeholder="서버 이름이나 화면 이름을 적어 주세요"
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
                  else if (e.key === "Enter") { e.preventDefault(); go(items[sel]); }
                }}
                className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-white/30" />
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-muted">Esc</kbd>
            </div>
            <ul ref={list} className="no-bar max-h-[50vh] overflow-y-auto p-2">
              {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">찾는 것이 없어요.</li>}
              {items.map((i, n) => (
                <li key={i.href + n}>
                  <button type="button" onMouseEnter={() => setSel(n)} onClick={() => go(i)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${n === sel ? "bg-accent/20 text-white" : "text-white/80"}`}>
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[11px] font-bold ${i.group === "서버" ? "bg-accent/25 text-[#c4b5fd]" : "bg-white/10 text-muted"}`}>{i.group === "서버" ? "S" : "→"}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{i.label}</span>{i.sub && <span className="block truncate text-xs text-muted">{i.sub}</span>}</span>
                    <span className="text-[11px] text-muted">{i.group}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
