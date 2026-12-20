import { Shell } from "@/components/Shell";
import { Code, Faq, Grid, LandEnd, LandHero, Pill, Split, Steps, Window, line, solid } from "@/components/Landing";
import { docsUrl } from "@aude/core/env";
import { Inquiry } from "./Inquiry";

export const metadata = { title: "Audest Business", description: "회사의 서버와 로그인을 한곳에서 관리해요. 회사 SSO, 접속 IP 제한, 감사 기록을 쓸 수 있어요." };

const PEOPLE = [["김", "김하늘", "소유자", "brand"], ["이", "이준서", "관리자", "muted"], ["박", "박서연", "멤버", "muted"], ["최", "최민재", "결제 담당", "muted"]] as const;
const LOG = [["방금", "이준서", "서버를 다시 켰어요"], ["12분 전", "박서연", "DNS 레코드를 고쳤어요"], ["1시간 전", "김하늘", "접속 IP를 추가했어요"], ["어제", "최민재", "요금제를 연장했어요"]];

export default function Page() {
  return (
    <Shell bare>
      <LandHero title="회사의 서버와 로그인을" accent="한곳에서 관리해요" text="문의하시면 회사 전용 관리 화면을 만들어 드려요." img="/img/apps.webp">
        <div className="flex flex-wrap gap-3"><a href="#contact" className={solid}>도입 문의</a><a href={docsUrl("/workspaces")} className={line}>가이드 보기</a></div>
      </LandHero>

      <div id="features" className="scroll-mt-20" />
      <Split title={<>회사 계정으로<br />로그인해요</>} text="직원이 새 비밀번호를 만들지 않아도 돼요." points={["Google, Microsoft, Okta를 지원해요", "퇴사하면 모든 기기에서 로그아웃시켜요", "인증서를 설치한 컴퓨터로도 로그인해요"]}>
        <Window title="accounts.audest.kr">
          <div className="mx-auto max-w-xs py-4 text-center"><div className="text-xl font-extrabold">회사 계정으로 로그인</div><div className="mt-5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-left text-sm">haneul@example.com</div><div className="mt-2 rounded-xl bg-white py-3 text-sm font-bold text-[#05060a]">계속하기</div><div className="mt-4 text-xs text-muted">example.com의 로그인 화면으로 이동해요</div></div>
        </Window>
      </Split>
      <Split flip title={<>맡은 일만큼만<br />권한을 줘요</>} points={["역할 다섯 가지로 나눠요", "정해진 IP에서만 관리하게 해요", "2단계 인증을 꼭 켜게 할 수 있어요"]}>
        <Window title="멤버" flush>
          <ul className="divide-y divide-white/5">{PEOPLE.map(([a, n, r, tone]) => <li key={n} className="flex items-center gap-4 px-5 py-3.5"><span className="grid h-10 w-10 place-items-center rounded-full bg-accent/25 font-bold text-[#cbbcff]">{a}</span><span className="flex-1 font-semibold">{n}</span><Pill tone={tone}>{r}</Pill></li>)}</ul>
        </Window>
      </Split>
      <Split title={<>누가 무엇을 했는지<br />남겨 둬요</>} points={["1년 동안 보관해요", "CSV로 받거나 보안 시스템으로 보내요"]}>
        <Window title="감사 기록" flush>
          <ul className="divide-y divide-white/5 text-sm">{LOG.map(([t, n, d]) => <li key={d} className="flex items-center gap-4 px-5 py-4"><span className="w-16 shrink-0 text-xs text-muted">{t}</span><b className="shrink-0">{n}</b><span className="min-w-0 flex-1 truncate text-white/75">{d}</span></li>)}</ul>
        </Window>
      </Split>
      <Split id="identity" flip title={<>우리 서비스에도<br />로그인을 붙여요</>} text="Audest Identity는 쓰던 인증 라이브러리에 주소와 키만 넣으면 돼요." points={["OpenID Connect를 지원해요", "사내 서비스를 로그인 한 번으로 써요"]}>
        <Code title="auth.ts">{`providers: [{
  id: "audest",
  name: "Audest",
  type: "oidc",
  issuer: "https://accounts.audest.kr",
  clientId: process.env.AUDEST_ID,
  clientSecret: process.env.AUDEST_SECRET,
}]`}</Code>
      </Split>
      <Grid title="팀이라면 무료로 시작해도 돼요" items={[["워크스페이스", "팀원을 초대해 서버와 도메인을 함께 관리해요.", "무료"], ["감사 기록", "팀은 30일, 기업은 1년 동안 보관해요.", "무료"], ["회사 SSO", "OpenID Connect · SAML 로 회사 계정 로그인, 그룹별 역할까지.", "기업"], ["자동 계정 관리", "SCIM 으로 입사 · 퇴사가 바로 반영돼요.", "기업"], ["접속 IP 제한 · 세션 정책", "사무실에서만, 정해진 시간만 관리해요.", "기업"], ["Audest Identity", "사내 서비스에 로그인을 붙여요.", "기업"], ["기록 내보내기", "보안 시스템으로 바로 보내요.", "기업"]]} />
      <Steps title="이렇게 시작해요" items={[["문의를 남겨요", "인원과 필요한 기능을 적어 주세요."], ["요금을 안내해요", "메일로 요금과 일정을 알려 드려요."], ["전용 화면을 받아요", "회사 관리 화면을 열고 SSO를 연결해요."]]} />
      <section id="contact" className="mx-auto max-w-2xl scroll-mt-20 px-5 py-14 md:py-20"><h2 className="text-center text-3xl font-extrabold tracking-tight md:text-[2.6rem]">도입 문의</h2><Inquiry /></section>
      <Faq items={[["먼저 써 볼 수 있나요?", "네. 팀 워크스페이스 화면의 \"기업으로 업그레이드\"에서 14일 동안 무료로 써 볼 수 있어요."], ["요금이 얼마인가요?", "인원과 기능에 따라 달라요. 문의를 남기시면 메일로 알려 드려요."], ["쓰던 워크스페이스를 기업으로 바꿀 수 있나요?", "네. 서버와 멤버를 그대로 두고 기업 기능만 켜 드려요."], ["세금계산서를 받을 수 있나요?", "네. 문의할 때 사업자 정보를 같이 알려 주세요."]]} />
      <LandEnd title="함께 시작해 보세요"><a href="#contact" className={solid}>도입 문의</a></LandEnd>
    </Shell>
  );
}
