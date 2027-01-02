import Link from "next/link";
import { redirect } from "next/navigation";
import { freeMonth, launchState } from "@aude/core/launch";
import { Shell } from "@/components/Shell";
import { ShareButtons } from "@/components/ShareButtons";
import { getUser } from "@/lib/session";
import { tiersFor } from "@/lib/plans";
import { BlockZero } from "./BlockZero";
import { Receipt } from "./Receipt";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "미리 가입 1개월 무료",
  description: "지금 가입하면 서버가 열린 뒤 첫 유료 서버를 1개월 무료로 쓸 수 있어요.",
  openGraph: { title: "첫 유료 서버 1개월 무료 | Audest", description: "마크 서버 첫 달에 낼 돈이 없어요. 지금 가입하고 받아 두세요.", images: [{ url: "/img/brand/ads/audest-receipt-wide-1200x630.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/img/brand/ads/audest-receipt-wide-1200x630.png"] },
};

/** 받은 서버로 할 수 있는 일 */
const PERKS = [
  ["컴퓨터를 꺼도 켜져 있어요", "방장이 자러 가도 친구들끼리 놀 수 있어요.", "/img/domains/server.webp"],
  ["모드팩을 골라서 설치해요", "목록에서 고르면 끝나요. 파일은 만지지 않아도 돼요.", "/img/variant/modpack.webp"],
  ["AI에게 말로 시켜요", "\"렉 원인 찾아줘\"라고 적으면 바로 확인해 줘요.", "/img/ai/hero.webp"],
  ["서버 공격을 막아 드려요", "기본으로 켜져 있고 돈을 더 받지 않아요.", "/img/domains/shield.webp"],
] as const;

/** 미리 가입 혜택: 첫 달 요금이 0원인 영수증과 받는 순서. 서버를 열면 미리 가입한 사람이 받는 방법으로 바뀐다 */
export default async function Page() {
  const { open, gift, until, maxKrw: nowKrw } = await launchState(), user = await getUser().catch(() => null), mine = user ? await freeMonth(user.id) : null;
  const maxKrw = mine?.maxKrw ?? nowKrw, max = maxKrw.toLocaleString("ko-KR");
  /** 가입 마감: 아직 가입하지 않은 사람에게만 */
  const end = gift && !user && until ? until.toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" }) : null;
  // 혜택을 껐으면 이미 받은 사람에게만 보인다
  if (user ? !mine : !gift) redirect(user ? "/pricing" : "/register");
  const phone = !!user?.phoneVerifiedAt;
  const button = open ? (user ? ["/order?mode=pool", "서버 고르기"] : ["/register?next=/trial", "1개월 무료 받기"]) : !user ? ["/register?next=/trial", "1개월 무료 받기"] : phone ? null : ["/account", "휴대폰 인증하기"];
  const top = tiersFor("MINECRAFT").filter((x) => x.priceKrw <= maxKrw).at(-1)!;
  // 끝낸 단계는 체크로 보여 준다
  const steps: [string, string, boolean][] = [["가입하기", "이메일로 가입하고 인증해요.", !!user], ["휴대폰 인증하기", "계정 화면에서 한 번만 하면 돼요.", phone], [open ? "서버 고르기" : "서버가 열리면 고르기", `한 달 ${max}원 이하 서버가 0원이 돼요.`, false]];
  const now = steps.findIndex((x) => !x[2]);
  const faq = [
    ["한 달이 지나면 돈이 나가나요?", "아니요. 저절로 결제되지 않아요. 계속 쓰고 싶을 때만 원래 가격으로 연장하면 돼요."],
    open ? ["누가 받을 수 있나요?", "혜택 기간에 가입하고 휴대폰을 인증한 사람이 받을 수 있어요."] : ["언제부터 쓸 수 있나요?", "서버가 열리면 바로 쓸 수 있어요. 가입과 인증은 지금 해 두면 돼요."],
    ["몇 번 받을 수 있나요?", `한 사람이 한 번, 처음 사는 유료 서버 1개에 쓸 수 있어요. 한 달 ${max}원 이하인 서버만 돼요.`],
    ["쿠폰과 같이 쓸 수 있나요?", "다른 할인이나 쿠폰과는 함께 쓸 수 없어요."],
  ] as const;
  const Cta = () => button && <Link href={button[0]!} className="inline-block rounded-full bg-white px-10 py-4 text-center text-lg font-bold text-[#05060a] transition hover:-translate-y-0.5 max-sm:w-full">{button[1]}</Link>;
  const ready = <p className="break-keep text-lg font-bold text-[#a3e68c]">혜택 받을 준비를 모두 마쳤어요. 서버가 열리면 바로 쓸 수 있어요.</p>;
  return (
    <Shell bare>
      <section className="relative flex h-[calc(100svh-4rem)] max-h-[960px] min-h-[640px] justify-center overflow-hidden px-5">
        <BlockZero />
        <div className="relative w-full max-w-4xl pt-[7svh] text-center">
          <h1 className="break-keep text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">{user ? "서버 이용료가" : "지금 가입하면"} 첫 달은<span className="sr-only"> 0원이에요</span></h1>
          <p className="mx-auto mt-3 max-w-xl break-keep text-white/80 md:text-lg">친구 10명이 노는 마크 서버도, 24시간 켜 둘 봇도 공짜로 시작해요.</p>
          <div className="mt-6">{button ? <Cta /> : ready}</div>
        </div>
        <p className="absolute inset-x-5 bottom-4 break-keep text-center text-xs text-white/75 sm:text-sm">{end ? `${end}까지 가입 · ` : ""}{open ? "" : "서버 오픈 후 사용 · "}월 {max}원 이하 첫 유료 서버 · 휴대폰 인증 · 1인 1회</p>
      </section>

      <div className="mx-auto max-w-6xl space-y-24 px-5 py-20 md:space-y-32 md:py-28">
        <section className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="break-keep text-3xl font-extrabold leading-tight tracking-tight md:text-5xl">한 달 {max}원 서버도<br />첫 달은 0원이에요</h2>
            <p className="mt-4 break-keep text-lg text-white/75">디스코드 봇과 웹사이트 서버도 똑같이 받을 수 있어요.</p>
          </div>
          <Receipt ram={`${top.memoryMb / 1024}GB`} fit={top.fit} krw={top.priceKrw} />
        </section>

        <section>
          <h2 className="break-keep text-3xl font-extrabold tracking-tight md:text-4xl">첫 달부터 모두 쓸 수 있어요</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {PERKS.map(([a, b, img]) => (
              <div key={a} className="reveal flex items-center gap-4 overflow-hidden rounded-3xl border border-line bg-[radial-gradient(90%_120%_at_100%_0%,rgba(139,107,255,.18),transparent)] p-5 md:gap-6 md:p-7">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt="" className="h-24 w-24 shrink-0 object-contain mix-blend-screen contrast-[1.45] [mask-image:radial-gradient(closest-side,#000_60%,transparent_90%)] md:h-36 md:w-36" />
                <div><h3 className="break-keep text-lg font-extrabold md:text-xl">{a}</h3><p className="mt-1.5 break-keep text-sm text-white/70 md:text-base">{b}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="text-3xl font-extrabold tracking-tight md:text-4xl">이렇게 받아요</h2>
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
          <h2 className="text-3xl font-extrabold tracking-tight md:text-4xl">자주 묻는 질문</h2>
          <div className="mt-6 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white/[0.02]">
            {faq.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-5 font-bold transition hover:bg-white/[0.03] md:px-7">{q}<svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg></summary>
                <p className="break-keep px-5 pb-5 text-white/75 md:px-7">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="rounded-[2rem] border border-accent/40 bg-[radial-gradient(80%_120%_at_50%_0%,rgba(139,107,255,.35),transparent)] px-5 py-14 text-center md:py-20">
          <h2 className="break-keep text-3xl font-extrabold tracking-tight md:text-5xl">{button ? "첫 달 0원, 지금 받아 두세요" : "같이 놀 친구에게도 알려 주세요"}</h2>
          {button && <div className="mt-8"><Cta /></div>}
          <div className="mt-8 flex justify-center"><ShareButtons url="/trial" text="마크 서버 첫 달이 0원이에요" className="justify-center" /></div>
        </section>
      </div>
    </Shell>
  );
}
