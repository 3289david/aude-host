"use client";
import { useEffect } from "react";

/**
 * 무료 서버 화면의 광고 한 줄. 유료 서버에는 나오지 않는다.
 * NEXT_PUBLIC_ADSENSE_CLIENT · NEXT_PUBLIC_ADSENSE_SLOT 이 있으면 외부 광고, 없으면 Audest 유료 서버 안내.
 * 높이를 정해 두어 콘솔이 아래로 밀리지 않게 한다.
 */
export function AdBanner() {
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
  const slot = process.env.NEXT_PUBLIC_ADSENSE_SLOT;
  useEffect(() => {
    if (!client || !slot) return;
    try { ((window as unknown as { adsbygoogle: unknown[] }).adsbygoogle ||= []).push({}); } catch { /* 광고 차단 등 */ }
  }, [client, slot]);
  const tag = <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-muted">광고</span>;
  if (client && slot) return (
    <div className="flex items-center gap-2 overflow-hidden rounded-2xl border border-line px-3 py-1.5">
      {tag}<ins className="adsbygoogle" style={{ display: "block", width: "100%", height: 60 }} data-ad-client={client} data-ad-slot={slot} />
    </div>
  );
  return (
    <a href="/order?mode=pool" className="flex items-center gap-3 rounded-2xl border border-line bg-white/[0.02] px-4 py-2 text-sm transition hover:border-white/30">
      {tag}<span className="min-w-0 flex-1 truncate text-white/85">유료 서버에는 광고가 없어요.</span><span className="shrink-0 font-bold text-accent">보기</span>
    </a>
  );
}
