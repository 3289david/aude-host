import Link from "next/link";
import { Shell } from "@/components/Shell";
import { ShareButtons } from "@/components/ShareButtons";
import { referralConfig } from "@aude/core/referral";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "무료로 받는 것",
  description: "Aude Host 에서 돈 안 내고 쓸 수 있는 것들. 무료 마크 서버, 무료 봇 서버, 무료 주소, 공격 차단, 저장공간 100GB 까지.",
  openGraph: { title: "Aude Host 에서 무료로 받는 것", description: "무료 마크 서버, 무료 주소, 공격 차단, 저장공간 100GB 까지.", images: [{ url: "/og/default.png", width: 1200, height: 630 }] },
};

// 모두 실제로 있는 기능만 (FAQ · 가이드와 같은 내용)
const BIG = [
  { img: "/img/minecraft.webp", title: "마크 서버 하나", body: "친구 10명 정도가 같이 놀기 넉넉한 크기 (램 4GB · CPU 4코어 · 저장공간 20GB). 7일마다 버튼 한 번이면 계속 무료예요.", href: "/order?mode=free", cta: "무료로 받기" },
  { img: "/img/discord-bot.webp", title: "봇 · 웹 · DB 하나 더", body: "디스코드 봇, 웹사이트, 데이터베이스 중 하나를 무료로 24시간 켜 둘 수 있어요 (램 1GB · CPU 1코어).", href: "/order?mode=free", cta: "무료로 받기" },
  { img: "/img/sites.webp", title: "무료 주소", body: "숫자 IP 대신 내이름.krl.kr · 내이름.mine.pub 같은 주소를 만들어요. 웹사이트엔 보안 연결(https)도 자동으로 붙어요.", href: "/docs", cta: "만드는 법" },
];
const SMALL: [string, string][] = [
  ["공격 차단 (Audefend)", "서버를 일부러 터뜨리는 공격을 모든 서버에서 기본으로 막아요."],
  ["저장공간 100GB 까지", "80% 넘게 쓰면 '+20GB 무료로 늘리기' 버튼이 나와요."],
  ["AI 도우미", "\"렉 원인 찾아줘\"처럼 말로 부탁하면 대신 해 줘요. 정해진 사용량 안에서 무료예요."],
  ["백업 10개 · 포트 100개", "서버마다 기본으로 들어 있어요. 트래픽 · DB 는 무제한이에요."],
  ["실시간 지도", "마크 월드를 웹에서 지도로 보여 주는 페이지를 켤 수 있어요."],
  ["화이트리스트 신청 링크", "링크만 보내면 친구가 직접 신청하고, 승인만 누르면 돼요."],
  ["공개 상태 페이지", "서버가 켜져 있는지 · 가동률을 누구나 볼 수 있는 페이지."],
  ["서버 둘러보기 등록", "내 마크 서버를 공개 목록에 올려 같이 놀 사람을 모아요."],
];

export default async function Page() {
  const pct = (await referralConfig().catch(() => ({ percent: 30 }))).percent;
  return (
    <Shell wide hero={{ title: "무료로 받는 것", accent: "돈 안 내고 이만큼 써요." }}>
      <div className="mx-auto max-w-6xl">
        <div className="grid gap-5 md:grid-cols-3">
          {BIG.map((b) => (
            <article key={b.title} className="flex flex-col overflow-hidden rounded-3xl border border-line bg-white/[0.03]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={b.img} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
              <div className="flex flex-1 flex-col p-6">
                <div className="text-xs font-bold text-[#a3e68c]">무료</div>
                <h2 className="mt-1 text-2xl font-extrabold">{b.title}</h2>
                <p className="mt-2 flex-1 text-white/75">{b.body}</p>
                <Link href={b.href} className="mt-5 self-start rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a]">{b.cta}</Link>
              </div>
            </article>
          ))}
        </div>

        <h2 className="mb-4 mt-14 text-sm font-semibold tracking-widest text-muted">모든 서버에 기본으로</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SMALL.map(([a, b]) => (
            <div key={a} className="rounded-2xl border border-line bg-white/[0.02] p-5">
              <div className="flex items-center gap-2 font-bold"><span className="text-[#a3e68c]">✓</span>{a}</div>
              <p className="mt-2 text-sm text-muted">{b}</p>
            </div>
          ))}
        </div>

        <div className="mt-14 grid gap-5 md:grid-cols-2">
          <div className="rounded-3xl border border-accent/30 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(139,92,246,.22),transparent)] p-7">
            <div className="text-sm font-bold text-accent">친구 초대</div>
            <h2 className="mt-1 text-2xl font-extrabold">친구가 서버를 만들면 둘 다 {pct}% 쿠폰</h2>
            <p className="mt-2 text-muted">대시보드의 '친구 초대'에서 내 링크를 받아 보내면 돼요.</p>
            <Link href="/invite" className="mt-5 inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a]">내 초대 링크</Link>
          </div>
          <div className="rounded-3xl border border-line bg-white/[0.03] p-7">
            <div className="text-sm font-bold text-muted">더 크게 쓰고 싶다면</div>
            <h2 className="mt-1 text-2xl font-extrabold">유료도 30일 500원부터</h2>
            <p className="mt-2 text-muted">필요한 만큼만 고르고, 자동 결제는 없어요.</p>
            <Link href="/pricing" className="mt-5 inline-block rounded-full border border-line px-5 py-2.5 text-sm font-bold hover:border-accent">요금 보기</Link>
          </div>
        </div>
        <ShareButtons url="/free" text="Aude Host 에서 무료로 받는 것" className="mt-10 justify-center" />
      </div>
    </Shell>
  );
}
