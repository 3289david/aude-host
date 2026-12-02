"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type SideItem = { href: string; label: string; warn?: boolean };

/** dash 왼쪽 세로 메뉴 (작은 화면에선 가로로 넘겨 보기) */
export function SideNav({ items }: { items: SideItem[] }) {
  const path = usePathname();
  const on = (h: string) => path === h || path.startsWith(`${h}/`);
  return (
    <nav className="flex gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none] md:flex-col md:overflow-visible">
      {items.map((x) => (
        <Link key={x.href} href={x.href}
          className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${on(x.href) ? "bg-accent/20 text-white" : x.warn ? "text-warn hover:bg-white/[0.04]" : "text-muted hover:bg-white/[0.04] hover:text-white"}`}>
          {x.label}
        </Link>
      ))}
    </nav>
  );
}
