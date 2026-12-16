"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Copy, cx } from "@/components/ui";

const TABS = [["/storage", "버킷"], ["/storage/keys", "액세스 키"], ["/storage/sites", "사이트"]] as const;
export const BucketIcon = ({ className = "h-5 w-5" }: { className?: string }) => <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="m4 6 2 12.5c.2 1.4 2.8 2.5 6 2.5s5.8-1.1 6-2.5L20 6" /></svg>;
/** 한 줄짜리 주소 + 복사 */
export const Uri = ({ text, label }: { text: string; label?: string }) => <span className="inline-flex min-w-0 max-w-full items-center gap-3 rounded-xl border border-line bg-black/30 px-3.5 py-2 text-xs">{label && <span className="shrink-0 text-muted">{label}</span>}<span className="min-w-0 truncate font-mono">{text}</span><Copy text={text} /></span>;
export const tabCls = (on: boolean) => cx("-mb-px shrink-0 border-b-2 px-1 py-3 text-sm font-semibold transition", on ? "border-accent text-white" : "border-transparent text-muted hover:text-white");

/** 저장소 화면들의 위쪽: 이름 · 주소 · 탭 */
export function Head({ endpoint, children }: { endpoint?: string; children?: React.ReactNode }) {
  const path = usePathname();
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><div className="flex min-w-0 flex-wrap items-center gap-4"><h1 className="text-3xl font-extrabold tracking-tight">S3 Storage</h1>{endpoint && <Uri label="엔드포인트" text={endpoint} />}</div><div className="flex gap-2">{children}</div></div>
      <nav aria-label="S3 Storage" className="no-bar mt-4 flex gap-6 overflow-x-auto border-b border-line">{TABS.map(([h, l]) => <Link key={h} href={h} aria-current={path === h ? "page" : undefined} className={tabCls(path === h)}>{l}</Link>)}</nav>
    </header>
  );
}
