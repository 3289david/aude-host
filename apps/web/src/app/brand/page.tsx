import { launchState } from "@aude/core/launch";
import { Shell } from "@/components/Shell";
import { Colors } from "./Colors";

export const dynamic = "force-dynamic";
export const metadata = { title: "브랜드 키트", description: "Audest 로고와 색, 광고 이미지를 받을 수 있어요." };

const B = "/img/brand";
const LOGOS = [
  ["흰 글자 로고", `${B}/logo/audest-wordmark-white.png`, "bg-[#14122a]", "h-14"],
  ["검은 글자 로고", `${B}/logo/audest-wordmark-black.png`, "bg-white", "h-14"],
  ["로고 그림 (SVG)", `${B}/logo/audest-logo.svg`, "bg-[#14122a]", "h-20"],
  ["앱 아이콘", `${B}/logo/audest-icon-512.png`, "bg-[#2a2748]", "h-20"],
] as const;
const ADS = [
  ["영수증 · 정사각", "audest-receipt-square-1080x1080"], ["마크 서버 · 정사각", "audest-minecraft-square-1080x1080"], ["공격 차단 · 정사각", "audest-protection-square-1080x1080"],
  ["영수증 · 가로", "audest-receipt-wide-1200x630"], ["마크 서버 · 가로", "audest-minecraft-wide-1200x630"], ["디스코드 봇 · 가로", "audest-bot-discord-960x540"],
  ["영수증 · 디스코드", "audest-receipt-discord-960x540"], ["영수증 · 스토리", "audest-receipt-story-1080x1920"], ["마크 서버 · 쇼츠", "audest-minecraft-shorts-1080x1920"],
] as const;

const Title = ({ children, zip }: { children: string; zip?: string }) => (
  <div className="mb-5 flex items-center justify-between gap-4">
    <h2 className="text-2xl font-extrabold">{children}</h2>
    {zip && <a href={zip} download className="shrink-0 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#05060a] transition hover:-translate-y-0.5">모두 받기</a>}
  </div>
);
const Item = ({ name, src, box, img, lazy }: { name: string; src: string; box: string; img: string; lazy?: boolean }) => (
  <figure className="overflow-hidden rounded-3xl border border-line bg-white/[0.03]">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <div className={`grid place-items-center p-5 ${box}`}><img src={src} alt={name} loading={lazy ? "lazy" : "eager"} className={`max-w-full object-contain ${img}`} /></div>
    <figcaption className="flex items-center justify-between gap-3 px-5 py-4"><b className="min-w-0 break-keep">{name}</b><a href={src} download aria-label={`${name} 받기`} className="shrink-0 rounded-full border border-white/20 px-4 py-2 text-sm font-semibold transition hover:bg-white/10">받기</a></figcaption>
  </figure>
);

/** 브랜드 키트: 로고 · 색 · 광고 이미지. 광고 이미지는 미리 가입 혜택이라 서버를 열면 숨긴다 */
export default async function Page() {
  const { open } = await launchState();
  return (
    <Shell wide hero={{ title: "브랜드 키트", accent: "로고와 이미지를 받아 가세요" }}>
      <div className="mx-auto max-w-5xl space-y-16">
        <section>
          <Title zip={`${B}/audest-logo.zip`}>로고</Title>
          <div className="grid gap-4 sm:grid-cols-2">{LOGOS.map(([name, src, box, img]) => <Item key={src} name={name} src={src} box={`h-48 ${box}`} img={img} />)}</div>
          <p className="mt-4 break-keep text-sm text-muted">Audest를 소개하는 글과 영상에 쓸 수 있어요. 로고의 모양과 색은 바꾸지 말아 주세요.</p>
        </section>
        <section><Title>색</Title><Colors /></section>
        {!open && (
          <section>
            <Title zip={`${B}/audest-ads.zip`}>광고 이미지</Title>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{ADS.map(([name, f]) => <Item key={f} lazy name={name} src={`${B}/ads/${f}.png`} box="h-72 bg-black/30" img="max-h-[15.5rem] rounded-xl" />)}</div>
          </section>
        )}
      </div>
    </Shell>
  );
}
