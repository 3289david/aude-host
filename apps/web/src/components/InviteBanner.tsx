"use client";
import Link from "next/link";
import { useApi } from "@/components/ui";
import { ShareButtons } from "@/components/ShareButtons";

type D = { link: string; config: { percent: number }; friends: { status: string }[]; coupons: { used: boolean }[] };

/** 대시보드: 친구 초대를 크게 */
export function InviteBanner() {
  const q = useApi<D>("/api/me/referrals");
  if (!q.data) return null;
  const d = q.data;
  const p = d.config.percent;
  const rewarded = d.friends.filter((f) => f.status === "REWARDED").length;
  const unused = d.coupons.filter((c) => !c.used).length;
  return (
    <section className="relative overflow-hidden rounded-3xl border border-accent/40 bg-[radial-gradient(90%_140%_at_0%_0%,rgba(139,92,246,.45),transparent_60%),radial-gradient(60%_120%_at_100%_100%,rgba(163,230,140,.18),transparent)] p-6 md:p-8">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/img/discord-bot.webp" alt="" className="pointer-events-none absolute -right-6 -top-4 hidden h-56 w-56 object-contain opacity-90 md:block" />
      <div className="relative md:pr-56">
        <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white">🎁 친구 초대</div>
        <h2 className="mt-3 text-[clamp(1.6rem,3.4vw,2.4rem)] font-extrabold leading-tight">친구 한 명 데려오면<br /><span className="text-[#a3e68c]">나도 친구도 {p}% 할인</span></h2>
        <p className="mt-2 text-white/75">친구가 이 링크로 가입하고 첫 서버를 만들면, 둘 다 유료 서버 {p}% 할인 쿠폰을 받아요.</p>
        <div className="mt-5 flex min-w-0 items-center gap-2 rounded-2xl border border-white/15 bg-black/35 px-4 py-3"><code className="min-w-0 flex-1 truncate text-[15px]">{d.link}</code></div>
        <ShareButtons url={d.link} text={`마크 서버 무료로 열 수 있는 곳이에요. 이 링크로 가입하면 ${p}% 할인 쿠폰도 받아요.`} className="mt-3" big />
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span>초대한 친구 <b className="text-lg">{d.friends.length}</b></span>
          <span>쿠폰 받은 친구 <b className="text-lg text-[#a3e68c]">{rewarded}</b></span>
          {unused > 0 && <span>쓸 수 있는 쿠폰 <b className="text-lg text-[#ffd166]">{unused}</b></span>}
          <Link href="/invite" className="ml-auto font-semibold text-white/80 hover:text-white">자세히 →</Link>
        </div>
      </div>
    </section>
  );
}
