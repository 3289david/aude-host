"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { tiersFor, groupOf } from "@aude/core/tiers";

type Ad = { title: string; sub: string };
const IMG = { game: "minecraft", light: "discord-bot", db: "database", vps: "vps" } as const;

/** 유료 서버 광고 문구. 가격은 요금표에서 그대로 가져온다 */
function adsFor(category?: string | null): Ad[] {
  const g = groupOf(category), tiers = tiersFor(category), x = tiers.find((t) => t.best) ?? tiers[0]!;
  const price = x.priceKrw.toLocaleString("ko-KR"), gb = x.memoryMb / 1024;
  return [
    { title: `${gb}GB 서버를 30일 ${price}원에 쓸 수 있어요`, sub: g === "game" ? `${x.fit}가 함께 놀기 좋아요.` : "봇이나 사이트를 계속 켜 두기 좋아요." },
    { title: "유료 서버는 한 번 결제하면 30일 동안 써요", sub: `무료 서버처럼 매주 연장하지 않아도 돼요. 30일 ${price}원이에요.` },
    { title: "유료 서버는 포트를 100개까지 쓸 수 있어요", sub: "음성 채팅이나 웹 지도 플러그인도 넉넉하게 넣어 보세요." },
  ].filter((_, i) => g === "game" || i < 2);
}

/**
 * 무료 서버 화면의 광고. 유료 서버에는 나오지 않는다.
 * NEXT_PUBLIC_ADSENSE_CLIENT · NEXT_PUBLIC_ADSENSE_SLOT 이 있으면 외부 광고, 없으면 Audest 유료 서버 광고.
 * 높이를 정해 두어 콘솔이 아래로 밀리지 않게 한다.
 */
export function AdBanner({ category }: { category?: string | null }) {
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT;
  const slot = process.env.NEXT_PUBLIC_ADSENSE_SLOT;
  const [i, setI] = useState(0);
  const external = !!client && !!slot;
  useEffect(() => {
    if (external) { try { ((window as unknown as { adsbygoogle: unknown[] }).adsbygoogle ||= []).push({}); } catch { /* 광고 차단 등 */ } return; }
    const id = setInterval(() => setI((n) => n + 1), 12_000);
    return () => clearInterval(id);
  }, [external]);
  if (external) return (
    <div className="flex items-center gap-2 overflow-hidden rounded-2xl border border-line px-3 py-1.5">
      <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-muted">광고</span>
      <ins className="adsbygoogle" style={{ display: "block", width: "100%", height: 60 }} data-ad-client={client} data-ad-slot={slot} />
    </div>
  );
  const ads = adsFor(category), ad = ads[i % ads.length]!;
  return (
    <Link href={`/order?mode=pool&line=${category ?? "MINECRAFT"}`} className="flex h-[72px] items-center gap-3 overflow-hidden rounded-2xl border border-accent/40 bg-accent/10 pl-2 pr-3 transition hover:border-accent sm:gap-4 sm:pr-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/img/thumb/${IMG[groupOf(category)]}.webp`} alt="" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
      <span className="min-w-0 flex-1">
        <b className="line-clamp-2 break-keep text-sm leading-snug sm:line-clamp-1 sm:text-base">{ad.title}</b>
        <span className="mt-0.5 hidden truncate text-sm text-muted sm:block">{ad.sub}</span>
      </span>
      <span className="shrink-0 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#05060a] sm:text-sm">구매하기</span>
    </Link>
  );
}
