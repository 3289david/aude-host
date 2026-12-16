"use client";
import { useState } from "react";
import Link from "next/link";
import { copyText } from "@/lib/copy";
import { toast, useApi } from "@/components/ui";

type D = { link: string; config: { percent: number } };

/** 대시보드: 친구 초대. 처음 온 사람도 헷갈리지 않게 버튼 하나만 (자세한 건 /event) */
export function InviteBanner() {
  const q = useApi<D>("/api/me/referrals");
  const [copied, setCopied] = useState(false);
  if (!q.data) return null;
  const d = q.data;
  const p = d.config.percent;
  async function copy() {
    if (await copyText(d.link)) { setCopied(true); setTimeout(() => setCopied(false), 2000); } else toast.err("복사하지 못했어요.");
  }
  return (
    <section className="relative overflow-hidden rounded-3xl border border-accent/40 bg-[radial-gradient(90%_140%_at_0%_0%,rgba(139,92,246,.45),transparent_60%),radial-gradient(60%_120%_at_100%_100%,rgba(163,230,140,.18),transparent)] p-5 md:p-7">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/img/discord-bot.webp" alt="" className="pointer-events-none absolute -right-4 -top-6 hidden h-44 w-44 object-contain opacity-90 md:block" />
      <div className="relative md:pr-44">
        <h2 className="text-xl font-extrabold md:text-2xl">친구를 초대하면 둘 다 {p}% 할인 쿠폰을 받아요</h2>
        <p className="mt-1.5 text-sm text-white/70 md:text-base">친구가 내 링크로 가입해서 서버를 만들면 쿠폰이 생겨요.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button onClick={copy} className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a] transition hover:bg-white/90">{copied ? "복사했어요" : "초대 링크 복사"}</button>
          <Link href="/event" className="text-sm font-semibold text-white/75 hover:text-white">자세히 보기 →</Link>
        </div>
      </div>
    </section>
  );
}
