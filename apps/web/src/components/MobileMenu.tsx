"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** audest.kr 휴대폰 화면: 메뉴 버튼을 누르면 소개 메뉴가 펼쳐진다 */
export function MobileMenu({ items }: { items: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="xl:hidden">
      <button type="button" aria-label="메뉴" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="grid h-9 w-9 place-items-center rounded-full text-white/80 hover:bg-white/10">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>
      {open && (
        <nav className="absolute inset-x-0 top-full border-b border-line bg-bg/95 px-5 py-3 backdrop-blur">
          {items.map((i) => (
            <Link key={i.href} href={i.href} onClick={() => setOpen(false)} className={`block rounded-xl px-3 py-3 text-base font-semibold ${path === i.href ? "text-white" : "text-white/70"} hover:bg-white/5`}>{i.label}</Link>
          ))}
        </nav>
      )}
    </div>
  );
}
