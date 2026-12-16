"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { Logo } from "./Logo";
import { ask, toast, cx } from "./ui";

export type SwitchItem = { id: string; name: string; href: string };
export type SwitchWs = { id: string; name: string; personal: boolean };
const Face = ({ w, big }: { w: SwitchWs; big?: boolean }) => <span aria-hidden="true" className={cx("grid shrink-0 place-items-center font-black", big ? "h-8 w-8 rounded-lg text-sm" : "h-5 w-5 rounded-md text-[11px]", w.personal ? "bg-white/15 text-white" : "bg-accent/30 text-[#d9ceff]")}>{w.name.slice(0, 1)}</span>;
const item = "flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-bold transition";

/** 누르면 아래로 열리는 메뉴. 바깥을 누르거나 Esc 로 닫힌다 */
function Drop({ label, button, children }: { label: string; button: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div ref={box} className="relative min-w-0">
      <button type="button" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)} className="flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-bold transition hover:bg-white/10">{button}
        <svg viewBox="0 0 24 24" className={cx("h-3.5 w-3.5 shrink-0 text-muted transition", open && "rotate-180")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
      {open && <nav aria-label={label} className="pop-in absolute left-0 top-full z-50 mt-3 w-60 space-y-2 rounded-2xl border border-line bg-panel p-3 shadow-2xl">{children(() => setOpen(false))}</nav>}
    </div>
  );
}

/** 로고 옆: 워크스페이스 / 서비스. 서버와 도메인은 고른 워크스페이스 안의 것만 보인다 */
export function SiteSwitcher({ items, here, home, tag, top, space, ws, list }: { items: SwitchItem[]; here: string; home: string; tag: string; /** 워크스페이스를 고르는 화면 */ top: string; /** 워크스페이스의 첫 화면이면 서비스가 아직 없다 */ space?: boolean; ws?: SwitchWs; list?: SwitchWs[] }) {
  const [busy, setBusy] = useState(false);
  const go = async (id: string) => { setBusy(true); try { await api("/api/workspaces/current", { body: { id } }); window.location.href = `${top}/${id}`; } catch (e) { toast.err(e); setBusy(false); } };
  const make = async (close: () => void) => {
    const name = (await ask.prompt("새 워크스페이스 이름", "", { placeholder: "우리 팀", ok: "만들기" }))?.trim(); if (!name) return;
    try { const w = await api<{ id: string }>("/api/workspaces", { body: { name } }); close(); await go(w.id); } catch (e) { toast.err(e); }
  };
  return (
    <div className="flex min-w-0 items-center gap-1 sm:gap-2">
      <a href={ws ? top : home} aria-label="Audest" className="flex shrink-0 items-center gap-2 text-[15px] font-semibold tracking-tight"><Logo size={24} /><span className={ws ? "hidden lg:inline" : ""}>Audest</span></a>
      {ws && list && <>
        <span aria-hidden="true" className="text-white/20">/</span>
        <Drop label={`워크스페이스: ${ws.name}`} button={<><Face w={ws} /><span className="max-w-[5.5rem] truncate sm:max-w-[10rem]">{ws.name}</span></>}>
          {(close) => <>
            {list.map((w) => <button key={w.id} type="button" disabled={busy} aria-current={w.id === ws.id ? "true" : undefined} onClick={() => (w.id === ws.id ? close() : void go(w.id))} className={cx(item, w.id === ws.id ? "bg-accent/20" : "hover:bg-white/[0.06]")}><Face w={w} big /><span className="min-w-0 flex-1 truncate">{w.name}</span></button>)}
            <div className="space-y-2 border-t border-line pt-2"><a href={`${top}/${ws.id}?tab=settings`} className={cx(item, "text-muted hover:bg-white/[0.06] hover:text-white")}>{ws.personal ? "워크스페이스 홈" : "멤버와 설정"}</a><button type="button" disabled={busy} onClick={() => void make(close)} className={cx(item, "text-muted hover:bg-white/[0.06] hover:text-white")}><span className="grid h-8 w-8 place-items-center rounded-lg border border-dashed border-white/25 text-lg font-normal">+</span>새 워크스페이스</button></div>
          </>}
        </Drop>
      </>}
      {ws && !space && <><span aria-hidden="true" className="text-white/20">/</span>
      <Drop label={`서비스: ${tag}`} button={<span className="truncate">{tag}</span>}>
        {() => items.map((x) => <a key={x.id} href={x.href} aria-current={x.id === here ? "page" : undefined} className={cx(item, x.id === here ? "bg-accent/20" : "hover:bg-white/[0.06]")}>{x.name}</a>)}
      </Drop></>}
      {!ws && here !== "servers" && <span className="rounded-lg bg-white/10 px-2.5 py-1 text-[13px] font-bold">{tag}</span>}
    </div>
  );
}
