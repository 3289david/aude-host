import Link from "next/link";
import { openUntil, OPEN_MAX_KRW } from "@aude/core/events";
import { Shell } from "@/components/Shell";
import { FloatArt } from "@/components/Motion";
import { ShareButtons } from "@/components/ShareButtons";
import { getUser } from "@/lib/session";
import { tiersFor } from "@/lib/plans";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "체험 기간 1개월 무료",
  description: "체험 기간에 가입하면 첫 유료 서버를 1개월 무료로 쓸 수 있어요.",
  openGraph: { title: "첫 유료 서버 1개월 무료 | Audest", description: "체험 기간에 가입하고 마크 서버나 디스코드 봇을 1개월 무료로 써 보세요.", images: [{ url: "/og/default.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/og/default.png"] },
};

const KINDS = [["MINECRAFT", "마인크래프트", "/img/minecraft.webp"], ["DISCORD_BOT", "디스코드 봇", "/img/discord-bot.webp"], ["APP", "앱 · 웹사이트", "/img/apps.webp"], ["DATABASE", "데이터베이스", "/img/database.webp"]] as const;
const ram = (mb: number) => (mb < 1024 ? `${mb}MB` : `${mb / 1024}GB`);

/** 체험 기간 안내: 받는 방법 · 고를 수 있는 서버 · 조건. 기간이 끝나면 끝났다고 알린다 */
export default async function Page() {
  const end = openUntil(), user = await getUser().catch(() => null), max = OPEN_MAX_KRW.toLocaleString("ko-KR");
  if (!end) return (
    <Shell wide hero={{ title: "체험 기간이 끝났어요", accent: "무료 마크 서버는 계속 만들 수 있어요" }}>
      <div className="text-center"><Link href="/order?mode=free&line=MINECRAFT" className="inline-block rounded-full bg-white px-8 py-4 font-bold text-[#05060a]">무료 서버 받기</Link></div>
    </Shell>
  );
  const last = new Date(end.getTime() - 1).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" });
  const go = user ? "/order?mode=pool" : "/register", cta = user ? "무료로 받기" : "가입하고 무료로 받기";
  const steps = [["가입해요", "이메일로 가입하고 인증해요."], ["휴대폰을 인증해요", "계정 화면에서 한 번만 하면 돼요."], ["서버를 골라요", `한 달 ${max}원 이하 서버를 고르면 0원이 돼요.`]];
  const rules = [`${last}까지 가입하고 서버를 받아야 해요.`, `처음 사는 유료 서버 1개만 돼요. 한 달 ${max}원 이하인 서버를 고를 수 있어요.`, "휴대폰 인증이 필요하고, 한 사람이 한 번만 받을 수 있어요.", "다른 할인이나 쿠폰과 함께 쓸 수 없어요.", "1개월이 지나고 계속 쓰려면 원래 가격으로 연장해요."];
  return (
    <Shell wide hero={{ title: "첫 유료 서버를", accent: "1개월 무료로 써 보세요" }}>
      <div className="mx-auto max-w-4xl space-y-14">
        <div className="text-center">
          <p className="break-keep text-lg text-white/80">지금은 체험 기간이에요. <b className="text-white">{last}</b>까지 받을 수 있어요.</p>
          <Link href={go} className="mt-6 inline-block rounded-full bg-white px-10 py-4 text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5 max-sm:w-full">{cta}</Link>
        </div>

        <section>
          <h2 className="text-2xl font-extrabold">이렇게 받아요</h2>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {steps.map(([a, b], i) => (
              <li key={a} className="flex gap-4 rounded-3xl border border-line bg-white/[0.03] p-5 md:flex-col md:p-6">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-lg font-extrabold">{i + 1}</span>
                <span><b className="block text-lg">{a}</b><span className="mt-1 block break-keep text-sm text-muted">{b}</span></span>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h2 className="text-2xl font-extrabold">고를 수 있는 서버</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {KINDS.map(([id, name, img]) => {
              const top = tiersFor(id).filter((x) => x.priceKrw <= OPEN_MAX_KRW).at(-1);
              return top && (
                <li key={id}>
                  <Link href={user ? `/order?mode=pool&line=${id}` : "/register"} className="flex items-center gap-4 rounded-3xl border border-line bg-white/[0.03] p-5 transition hover:border-white/30">
                    <FloatArt src={img} className="h-16 w-16" />
                    <span className="min-w-0"><b className="block text-lg">{name}</b><span className="block text-sm text-muted">램 {ram(top.memoryMb)}까지</span><span className="mt-1 block text-sm"><s className="text-muted">{top.priceKrw.toLocaleString("ko-KR")}원</s> <b className="text-[#a3e68c]">1개월 0원</b></span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-3xl border border-line bg-white/[0.02] p-6 md:p-8">
          <h2 className="text-xl font-extrabold">꼭 확인해 주세요</h2>
          <ul className="mt-4 list-disc space-y-2 break-keep pl-5 text-sm text-white/80 md:text-base">{rules.map((r) => <li key={r}>{r}</li>)}</ul>
        </section>

        <div className="flex justify-center"><ShareButtons url="/trial" text="Audest 첫 유료 서버 1개월 무료" /></div>
      </div>
    </Shell>
  );
}
