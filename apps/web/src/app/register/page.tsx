import { redirect } from "next/navigation";
import { nextUrl } from "@/lib/hosts";
import { SITES, siteOfUrl } from "@/lib/where";
import { socialOn } from "@/lib/social";
import { Shell } from "@/components/Shell";
import { AuthForm } from "@/components/AuthForm";
import { getUser } from "@/lib/session";
import { referralConfig } from "@aude/core/referral";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ invited?: string }> }) {
  if ((await searchParams).invited !== "1") return { title: "회원가입" };
  return {
    title: "친구 초대", description: "친구가 Audest에 초대했어요. 가입하고 첫 서버를 만들면 할인 쿠폰을 드려요.",
    openGraph: { title: "친구가 Audest에 초대했어요", description: "마크 서버를 무료로 열 수 있고, 첫 서버를 만들면 할인 쿠폰도 받아요.", images: [{ url: "/og/invite.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", images: ["/og/invite.png"] },
  };
}
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; invited?: string }> }) {
  // 이미 로그인했으면 가려던 곳(없으면 대시보드)으로
  const next = (await searchParams).next;
  if (await getUser().catch(() => null)) redirect(nextUrl(next));
  const invited = (await searchParams).invited === "1";
  const pct = invited ? (await referralConfig().catch(() => ({ percent: 30 }))).percent : 0;
  return (
    <Shell plain>
      {invited && <div className="mx-auto mb-6 max-w-md rounded-2xl border border-accent/40 bg-accent/10 px-5 py-4 text-center text-sm">친구 초대로 오셨네요! 가입하고 휴대폰 인증 후 첫 서버를 만들면 <b className="text-[#a3e68c]">{pct}% 할인 쿠폰</b>을 드려요.</div>}
      <AuthForm mode="register" go={nextUrl(next, "/order?mode=free&line=MINECRAFT")} service={SITES[siteOfUrl(nextUrl(next))].name} social={{ kakao: socialOn("kakao"), naver: socialOn("naver") }} />
    </Shell>
  );
}
