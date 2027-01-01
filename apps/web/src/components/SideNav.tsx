"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef } from "react";
import { DiscordIcon } from "./Discord";

export type IconName = "home" | "servers" | "cart" | "globe" | "link" | "shield" | "coin" | "gift" | "tools" | "help" | "user" | "admin" | "sparkles" | "team" | "dns" | "phone" | "back" | "box" | "db" | "lock" | "key" | "clock" | "queue" | "pulse" | "list" | "mail" | "net";
export type SideItem = { /** 이 항목 위에 붙일 묶음 이름 (데스크탑) */ group?: string; href: string; label: string; icon: IconName; warn?: boolean; /** 이 주소에서만 켜짐 */ exact?: boolean; /** 주소에 tab 이 없을 때만 켜짐 */ tabs?: boolean; /** 이 tab 들에서도 켜짐 (작은 메뉴) */ also?: string[]; /** 이 주소 아래에서는 꺼짐 */ not?: string | string[] };

const P: Record<IconName, React.ReactNode> = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></>,
  servers: <><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></>,
  cart: <><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2" /><circle cx="10" cy="20" r="1" /><circle cx="18" cy="20" r="1" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  shield: <><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" /><path d="M9 12l2 2 4-4" /></>,
  coin: <><circle cx="12" cy="12" r="9" /><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.7 0-2.8.9-2.8 2s1 1.7 2.8 2 2.8.9 2.8 2-1.1 2-2.8 2c-1 0-2-.5-2.5-1.5M12 6.5v11" /></>,
  gift: <><rect x="3" y="8" width="18" height="5" rx="1" /><path d="M5 13v8h14v-8M12 8v13M12 8S10.5 3.5 8 4s-1.5 4 4 4zM12 8s1.5-4.5 4-4 1.5 4-4 4z" /></>,
  tools: <><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><circle cx="17" cy="9" r="2.5" /><path d="M16 14.5a5 5 0 0 1 5.5 5" /></>,
  dns: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 10h18M8 15h.01M12 15h4" /></>,
  back: <><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></>,
  box: <><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" /><path d="m3 7.5 9 4.5 9-4.5M12 12v9" /></>,
  db: <><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14.5v2.5" /></>,
  key: <><circle cx="8" cy="15" r="4.5" /><path d="m11.5 11.5 8-8M16 7l3 3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  queue: <><rect x="3" y="4" width="18" height="4.5" rx="1.5" /><rect x="3" y="10" width="13" height="4.5" rx="1.5" /><rect x="3" y="16" width="8" height="4.5" rx="1.5" /></>,
  pulse: <path d="M3 12h4l2.5-7 5 14 2.5-7h4" />,
  net: <><circle cx="12" cy="5" r="2.5" /><circle cx="5" cy="19" r="2.5" /><circle cx="19" cy="19" r="2.5" /><path d="M12 7.5v4M12 11.5 6.5 17M12 11.5l5.5 5.5" /></>,
  list: <path d="M4 6h16M4 11h11M4 16h16M4 21h8" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></>,
  phone: <><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></>,
  sparkles: <><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  admin: <><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
};

function Icon({ name, className }: { name: IconName; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{P[name]}</svg>;
}

/** dash 메뉴: 데스크탑은 왼쪽 세로, 모바일은 위쪽 가로 (넘겨 보기) */
export function SideNav({ items, discord, spaces }: { items: SideItem[]; discord?: string; /** 휴대폰 메뉴 끝에 넣을 워크스페이스 고르기 주소 (PC 는 위쪽 줄에 있다) */ spaces?: string }) {
  const path = usePathname(), tab = useSearchParams().get("tab");
  // "?tab=dns" 처럼 한 화면의 칸을 여는 메뉴는 주소의 tab 으로 켠다
  const on = (x: SideItem) => x.href.includes("?tab=") ? x.href === `${path}?tab=${tab}` || (!!tab && !!x.also?.includes(tab) && x.href.startsWith(`${path}?`)) : x.tabs ? path === x.href && !tab : path === x.href || (!x.exact && ![x.not ?? []].flat().some((n) => path.startsWith(n)) && path.startsWith(`${x.href}/`));
  const nav = useRef<HTMLElement>(null), dense = items.some((x) => x.group);
  useEffect(() => { const n = nav.current, a = n?.querySelector<HTMLElement>("[aria-current]"); if (n && a && n.scrollWidth > n.clientWidth) n.scrollTo({ left: a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2, behavior: "smooth" }); }, [path, tab]);
  return (
    <nav ref={nav} aria-label="메뉴" className="relative -mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto whitespace-nowrap px-1 [scrollbar-width:none] md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:px-0">
      {items.map((x) => {
        const active = on(x);
        return (
          <Fragment key={x.href}>{x.group && <span className="hidden px-3.5 pb-1 pt-4 text-xs font-semibold text-white/35 md:block">{x.group}</span>}
          <Link href={x.href} aria-current={active ? "page" : undefined}
            className={`group flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-semibold transition md:gap-3 md:rounded-xl md:px-3.5 md:text-[15px] ${dense ? "md:py-2.5" : "md:py-3 lg:py-3.5"} ${
              active ? "bg-accent/20 text-white" : x.warn ? "text-warn hover:bg-white/[0.05]" : "text-muted hover:bg-white/[0.05] hover:text-white"}`}>
            <Icon name={x.icon} className={`h-4 w-4 shrink-0 md:h-5 md:w-5 ${active ? "text-accent" : ""}`} />
            {x.label}
          </Link></Fragment>
        );
      })}
      {spaces && <a href={spaces} className="flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-semibold text-muted transition hover:text-white md:hidden"><Icon name="team" className="h-4 w-4 shrink-0" />워크스페이스</a>}
      {discord && (
        <a href={discord} target="_blank" rel="noopener noreferrer"
          className="flex shrink-0 items-center gap-2 rounded-full bg-[#5865F2]/15 px-3.5 py-2 text-[13px] font-semibold text-[#aab2ff] transition hover:bg-[#5865F2] hover:text-white md:mt-4 md:gap-3 md:rounded-xl md:py-3 md:text-[15px]">
          <DiscordIcon className="h-4 w-4 shrink-0 md:h-5 md:w-5" />디스코드 서버
        </a>
      )}
    </nav>
  );
}
