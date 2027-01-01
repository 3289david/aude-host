import Link from "next/link";
import { launchState, OPEN_MAX_KRW } from "@aude/core/launch";
import { Shell } from "@/components/Shell";
import { ShareButtons } from "@/components/ShareButtons";
import { getUser } from "@/lib/session";
import { tiersFor } from "@/lib/plans";
import { Receipt } from "./Receipt";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "미리 가입 1개월 무료",
  description: "지금 가입하면 서버가 열린 뒤 첫 유료 서버를 1개월 무료로 쓸 수 있어요.",
  openGraph: { title: "첫 유료 서버 1개월 무료 | Audest", description: "마크 서버 첫 달에 낼 돈이 없어요. 지금 가입하고 받아 두세요.", images: [{ url: "/img/brand/ads/audest-receipt-wide-1200x630.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/img/brand/ads/audest-receipt-wide-1200x630.png"] },
};

const KINDS = [["MINECRAFT", "마크 서버", "마크 서버"], ["DISCORD_BOT", "디스코드 봇", "봇 서버"], ["APP", "앱 · 웹사이트", "앱 서버"], ["DATABASE", "데이터베이스", "DB 서버"]] as const;
const ram = (mb: number) => (mb < 1024 ? `${mb}MB` : `${mb / 1024}GB`);

/** 미리 가입 혜택: 고른 서버의 첫 달 요금이 0원인 영수증과 받는 순서. 서버를 열면 미리 가입한 사람이 받는 방법으로 바뀐다 */
export default async function Page() {
  const { open } = await launchState(), user = await getUser().catch(() => null), max = OPEN_MAX_KRW.toLocaleString("ko-KR");
  const phone = !!user?.phoneVerifiedAt;
  const button = open ? (user ? ["/order?mode=pool", "서버 고르기"] : ["/login?next=/order?mode=pool", "로그인"]) : !user ? ["/register?next=/trial", "1개월 무료 받기"] : phone ? null : ["/account", "휴대폰 인증하기"];
  const kinds = KINDS.map(([id, name, item]) => ({ id, name, item, sizes: tiersFor(id).filter((x) => x.priceKrw <= OPEN_MAX_KRW).map((x) => ({ ram: ram(x.memoryMb), fit: x.fit, krw: x.priceKrw })) }));
  // 끝낸 단계는 체크로 보여 준다
  const steps: [string, string, boolean][] = [["가입하기", "이메일로 가입하고 인증해요.", !!user], ["휴대폰 인증하기", "계정 화면에서 한 번만 하면 돼요.", phone], [open ? "서버 고르기" : "서버가 열리면 고르기", `한 달 ${max}원 이하 서버가 0원이 돼요.`, false]];
  const now = steps.findIndex((x) => !x[2]);
  const faq = [
    ["한 달이 지나면 돈이 나가나요?", "아니요. 저절로 결제되지 않아요. 계속 쓰고 싶을 때만 원래 가격으로 연장하면 돼요."],
    open ? ["누가 받을 수 있나요?", "서버를 열기 전에 가입하고 휴대폰을 인증한 사람이 받을 수 있어요."] : ["언제부터 쓸 수 있나요?", "서버가 열리면 바로 쓸 수 있어요. 가입과 인증은 지금 해 두면 돼요."],
    ["몇 번 받을 수 있나요?", `한 사람이 한 번, 처음 사는 유료 서버 1개에 쓸 수 있어요. 한 달 ${max}원 이하인 서버만 돼요.`],
    ["쿠폰과 같이 쓸 수 있나요?", "다른 할인이나 쿠폰과는 함께 쓸 수 없어요."],
  ] as const;
  const Cta = () => button && <Link href={button[0]!} className="inline-block rounded-full bg-white px-10 py-4 text-center text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5 max-sm:w-full">{button[1]}</Link>;
  return (
    <Shell wide>
      <div className="mx-auto max-w-6xl space-y-20 py-4 md:py-10">
        <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <div>
            <h1 className="break-keep text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">{open ? "미리 가입했다면" : "지금 가입하면"}<br /><span className="text-grad-accent">첫 달에 낼 돈이 없어요</span></h1>
            <p className="mt-5 break-keep text-lg text-white/80">친구 10명이 노는 마크 서버도, 24시간 켜 둘 봇도 첫 달은 0원이에요.</p>
            <div className="mt-8">{button ? <Cta /> : <p className="break-keep text-lg font-bold text-[#a3e68c]">혜택 받을 준비를 모두 마쳤어요. 서버가 열리면 바로 쓸 수 있어요.</p>}</div>
            <p className="mt-4 break-keep text-sm text-muted">{open ? "" : "서버 오픈 후 사용 · "}월 {max}원 이하 첫 유료 서버 · 휴대폰 인증 · 1인 1회</p>
          </div>
          <Receipt kinds={kinds} />
        </section>

        <section>
          <h2 className="text-2xl font-extrabold md:text-3xl">이렇게 받아요</h2>
          <ol className="mt-6 grid gap-3 md:grid-cols-3">
            {steps.map(([a, b, done], i) => (
              <li key={a} aria-current={i === now ? "step" : undefined} className={`flex gap-4 rounded-3xl border p-6 md:flex-col ${i === now ? "border-accent bg-accent/10" : "border-line bg-white/[0.03]"}`}>
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-lg font-extrabold ${done ? "bg-[#a3e68c] text-[#05060a]" : i === now ? "bg-accent" : "bg-white/10"}`}>{done ? <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-label="끝냄"><path d="M5 12.5 10 17.5 19 7" /></svg> : i + 1}</span>
                <span><b className="block text-lg">{a}</b><span className="mt-1 block break-keep text-sm text-muted">{b}</span></span>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h2 className="text-2xl font-extrabold md:text-3xl">자주 묻는 질문</h2>
          <div className="mt-6 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
            {faq.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-5 font-bold transition hover:bg-white/[0.03] md:px-7">{q}<svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg></summary>
                <p className="break-keep px-5 pb-5 text-white/75 md:px-7">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="flex flex-col items-center gap-5 text-center">
          <h2 className="break-keep text-2xl font-extrabold md:text-3xl">같이 놀 친구에게도 알려 주세요</h2>
          <ShareButtons url="/trial" text="마크 서버 첫 달이 0원이에요" className="justify-center" />
        </section>
      </div>
    </Shell>
  );
}
