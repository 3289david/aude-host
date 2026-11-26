"use client";
import { useEffect } from "react";

/** 무료 티어 사용자용 광고 (NEXT_PUBLIC_ADSENSE_CLIENT / NEXT_PUBLIC_ADSENSE_SLOT 설정 시에만 표시) */
export function AdBanner() {
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
  const slot = process.env.NEXT_PUBLIC_ADSENSE_SLOT;
  useEffect(() => {
    if (!client || !slot) return;
    try { ((window as unknown as { adsbygoogle: unknown[] }).adsbygoogle ||= []).push({}); } catch { /* 광고 차단 등 */ }
  }, [client, slot]);
  if (!client || !slot) return null;
  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="mb-1 text-[10px] text-muted">광고 · 유료 플랜에서는 표시되지 않습니다</div>
      <ins className="adsbygoogle block" data-ad-client={client} data-ad-slot={slot} data-ad-format="auto" data-full-width-responsive="true" />
    </div>
  );
}
