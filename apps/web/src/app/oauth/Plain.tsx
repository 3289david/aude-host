import { Logo } from "@/components/Logo";

/** 로그인 허용 · 로그아웃처럼 메뉴 없이 가운데 카드 하나만 보이는 화면 */
export function Plain({ title, logo, color, children }: { title: string; logo?: string | null; color?: string | null; children: React.ReactNode }) {
  return (
    <main className="theme-dark grid min-h-screen place-items-center p-5">
      <div className="pop-in w-full max-w-md overflow-hidden rounded-3xl border border-line bg-panel">
        <div className="h-1.5" style={{ background: color ?? "#8b6cff" }} />
        <div className="p-7">
          <div className="flex items-center gap-3">
            <Logo size={36} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logo && <><span className="text-muted" aria-hidden="true">→</span><img src={logo} alt="" referrerPolicy="no-referrer" className="h-9 w-9 rounded-lg object-cover" /></>}
          </div>
          <h1 className="mt-5 text-xl font-extrabold">{title}</h1>
          <div className="mt-3">{children}</div>
        </div>
      </div>
    </main>
  );
}
