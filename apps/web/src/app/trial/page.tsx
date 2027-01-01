import Link from "next/link";
import { launchState, OPEN_MAX_KRW } from "@aude/core/launch";
import { Shell } from "@/components/Shell";
import { FloatArt } from "@/components/Motion";
import { ShareButtons } from "@/components/ShareButtons";
import { getUser } from "@/lib/session";
import { tiersFor } from "@/lib/plans";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "미리 가입 1개월 무료",
  description: "지금 가입하면 서버가 열린 뒤 첫 유료 서버를 1개월 무료로 쓸 수 있어요.",
  openGraph: { title: "첫 유료 서버 1개월 무료 | Audest", description: "지금 가입하고 서버가 열리면 마크 서버나 디스코드 봇을 1개월 무료로 써 보세요.", images: [{ url: "/og/default.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/og/default.png"] },
};

const KINDS = [["MINECRAFT", "마인크래프트", "/img/minecraft.webp"], ["DISCORD_BOT", "디스코드 봇", "/img/discord-bot.webp"], ["APP", "앱 · 웹사이트", "/img/apps.webp"], ["DATABASE", "데이터베이스", "/img/database.webp"]] as const;
const ram = (mb: number) => (mb < 1024 ? `${mb}MB` : `${mb / 1024}GB`);

const Box = ({ href, className, children }: { href: string | null; className: string; children: React.ReactNode }) => (href ? <Link href={href} className={`${className} transition hover:border-white/30`}>{children}</Link> : <div className={className}>{children}</div>);

/** 체험 기간 안내: 지금은 가입만 받는다. 서버를 열면 미리 가입한 사람이 받는 방법으로 바뀐다 */
export default async function Page() {
  const { open } = await launchState(), user = await getUser().catch(() => null), max = OPEN_MAX_KRW.toLocaleString("ko-KR");
  const early = !!user && !!user.phoneVerifiedAt;
  const button = open ? (user ? ["/order?mode=pool", "서버 고르기"] : ["/login?next=/order?mode=pool", "로그인"]) : !user ? ["/register?next=/trial", "1개월 무료 받기"] : early ? null : ["/account", "휴대폰 인증하기"];
  const steps = [["가입해요", "이메일로 가입하고 인증해요."], ["휴대폰을 인증해요", "계정 화면에서 한 번만 하면 돼요."], [open ? "서버를 골라요" : "서버가 열리면 골라요", `한 달 ${max}원 이하 서버를 고르면 0원이 돼요.`]];
  const rules = [open ? "서버를 열기 전에 가입한 사람만 받을 수 있어요." : "서버를 열기 전에 가입한 사람에게 드리는 혜택이에요. 서버 만들기와 혜택 사용은 서버가 열린 뒤부터 할 수 있어요.", `처음 사는 유료 서버 1개만 돼요. 한 달 ${max}원 이하인 서버를 고를 수 있어요.`, "휴대폰 인증이 필요하고, 한 사람이 한 번만 받을 수 있어요.", "다른 할인이나 쿠폰과 함께 쓸 수 없어요.", "1개월이 지나고 계속 쓰려면 원래 가격으로 연장해요."];
  return (
    <Shell wide hero={open ? { title: "미리 가입했다면", accent: "1개월 무료예요" } : { title: "지금 가입하면", accent: "1개월 무료예요" }}>
      <div className="mx-auto max-w-4xl space-y-14">
        <div className="text-center">
          <p className="break-keep text-lg text-white/80">{open ? "미리 가입한 사람은 첫 유료 서버를 1개월 무료로 쓸 수 있어요." : "친구 10명이 놀 수 있는 마크 서버도 첫 달은 0원이에요."}</p>
          {button ? <Link href={button[0]!} className="mt-6 inline-block rounded-full bg-white px-10 py-4 text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5 max-sm:w-full">{button[1]}</Link> : <p className="mt-6 text-lg font-bold text-[#a3e68c]">혜택 받을 준비를 모두 마쳤어요. 서버가 열리면 바로 쓸 수 있어요.</p>}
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
          <h2 className="text-2xl font-extrabold">{open ? "고를 수 있는 서버" : "첫 달 0원으로 쓸 수 있는 서버"}</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {KINDS.map(([id, name, img]) => {
              const top = tiersFor(id).filter((x) => x.priceKrw <= OPEN_MAX_KRW).at(-1);
              return top && (
                <li key={id}>
                  <Box href={open && user ? `/order?mode=pool&line=${id}` : null} className="flex items-center gap-4 rounded-3xl border border-line bg-white/[0.03] p-5">
                    <FloatArt src={img} className="h-16 w-16" />
                    <span className="min-w-0"><b className="block text-lg">{name}</b><span className="block text-sm text-muted">램 {ram(top.memoryMb)}까지</span><span className="mt-1 block text-sm"><s className="text-muted">{top.priceKrw.toLocaleString("ko-KR")}원</s> <b className="text-[#a3e68c]">1개월 0원</b></span></span>
                  </Box>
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
