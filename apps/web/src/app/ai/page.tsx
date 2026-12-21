import { Shell } from "@/components/Shell";
import { Faq, LandEnd, LandHero, Split, line, solid } from "@/components/Landing";
import { AiChatDemo } from "@/components/AiChatDemo";
import { appUrl } from "@aude/core/env";

export const metadata = {
  title: "Audest AI",
  description: "서버와 도메인을 말로 관리해요. 찾아보고 복사하고 붙여 넣을 필요 없이, 하고 싶은 일을 말하면 AI가 해요.",
  openGraph: { title: "Audest AI", description: "서버와 도메인을 말로 관리해요.", images: [{ url: "/img/ai/hero.webp", width: 1024, height: 1024 }] },
};

const Pic = ({ src }: { src: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt="" loading="lazy" decoding="async" width={1024} height={1024} className="mx-auto w-full max-w-sm rounded-3xl" />
);

export default function Page() {
  const start = appUrl("/dashboard");
  return (
    <Shell bare>
      <LandHero title="서버 관리를" accent="말로 해요" text="찾아보고, 명령어를 복사하고, 붙여 넣을 필요가 없어요. 하고 싶은 일을 말하면 AI가 해요." img="/img/ai/hero.webp">
        <div className="flex flex-wrap gap-3"><a href={start} className={solid}>AI에게 말해 보기</a><a href="/blog/audest-ai" className={line}>소개 글 읽기</a></div>
      </LandHero>

      <Split title={<>“켜 줘” 한 마디면<br />끝나요</>} points={["상태 · 로그 · 접속 주소를 바로 알려 줘요", "켜기 · 끄기 · 다시 시작 · 백업을 대신 해요", "콘솔 명령도 말로 보내요"]}>
        <div className="rounded-3xl border border-white/10 bg-white/[0.03]"><AiChatDemo /></div>
      </Split>

      <Split flip title={<>서버와 도메인을<br />같이 붙여요</>} text="+ 버튼이나 @ 로 서버와 도메인을 붙이고 “이 도메인을 서버에 이어 줘”라고 하면 DNS까지 맞춰요." points={["여러 서버와 도메인을 한 번에 붙여요", "보고 있던 서버는 저절로 붙어요"]}>
        <Pic src="/img/ai/attach.webp" />
      </Split>

      <Split title={<>바꾸는 일은<br />먼저 물어봐요</>} text="서버를 끄거나 DNS를 바꾸기 전에는 “예 · 아니오”를 꼭 물어요. 보는 일만 바로 해요." points={["잘못 알아들어도 서버는 그대로예요", "내 권한 안에서만 움직여요"]}>
        <Pic src="/img/ai/confirm.webp" />
      </Split>

      <Split flip title={<>처음이어도,<br />익숙해도</>} text="처음 쓰는 사람은 AI가 지금 상황에 맞는 말을 먼저 골라 줘요. 익숙한 사람은 바로 말하면 돼요." points={["답할 때마다 다음에 할 일을 골라 줘요", "컴퓨터 · 태블릿 · 휴대폰 어디서나", "대화 기록이 남아서 이어서 말해요"]}>
        <Pic src="/img/ai/anywhere.webp" />
      </Split>

      <Faq items={[
        ["돈이 드나요?", "아니요. AI 채팅은 무료예요. 아주 많이 쓰면 잠시 쉬었다가 다시 쓸 수 있어요."],
        ["AI가 마음대로 서버를 바꾸지 않나요?", "바꾸는 일은 언제나 먼저 물어보고, “예”를 눌러야 해요."],
        ["어디서 쓰나요?", "로그인하면 홈이 바로 AI 채팅이에요. 도메인 화면에서도 '홈'을 누르면 돼요."],
      ]} />
      <LandEnd title="지금 말해 보세요"><a href={start} className={solid}>AI에게 말해 보기</a></LandEnd>
    </Shell>
  );
}
