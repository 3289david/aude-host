"use client";
import { useEffect, useRef, useState } from "react";
import { Logo } from "./Logo";

export type SwitchItem = { id: string; name: string; desc: string; href: string };
/** 로고 옆의 서비스 전환. 다른 서비스로 가는 길은 여기 하나뿐이라 보던 화면이 갑자기 바뀌지 않는다 */
export function SiteSwitcher({ items, here, home, tag }: { items: SwitchItem[]; here: string; home: string; tag: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div ref={box} className="relative flex items-center gap-2">
      <a href={home} className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><Logo size={24} />Audest</a>
      <button type="button" aria-expanded={open} aria-haspopup="menu" aria-label={`지금은 ${tag}. 다른 서비스로 바꾸기`} onClick={() => setOpen(!open)}
        className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[13px] font-bold transition hover:bg-white/15">{tag}
        <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
      {open && (
        <div role="menu" className="pop-in absolute left-0 top-full z-50 mt-2 w-72 rounded-2xl border border-line bg-panel p-2 shadow-2xl">
          <div className="px-3 pb-1 pt-2 text-xs text-muted">서비스 바꾸기</div>
          {items.map((x) => (
            <a key={x.id} role="menuitem" href={x.href} aria-current={x.id === here ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${x.id === here ? "bg-accent/20" : "hover:bg-white/[0.06]"}`}>
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{x.name}</span><span className="block text-xs text-muted">{x.desc}</span></span>
              {x.id === here && <span className="text-xs font-semibold text-[#c4b5fd]">지금 여기</span>}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
