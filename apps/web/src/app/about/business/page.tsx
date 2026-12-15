import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { docsUrl } from "@aude/core/env";
import { Inquiry } from "./Inquiry";

export const metadata = { title: "Audest Business", description: "팀과 회사가 서버, 도메인, 로그인을 함께 관리하는 Audest Business예요." };

const FEATURES: [string, string, boolean][] = [
  ["워크스페이스", "팀원을 초대하고 소유자, 관리자, 멤버, 결제 담당, 보기만의 다섯 역할로 나눠요.", false],
  ["2단계 인증 필수", "멤버 모두 2단계 인증이나 패스키를 켜야 서버를 관리할 수 있게 해요.", false],
  ["감사 기록", "누가 언제 무엇을 했는지 남아요. 팀은 30일, 기업은 1년 동안 볼 수 있어요.", false],
  ["회사 SSO", "직원이 Google Workspace, Microsoft Entra ID, Okta 계정으로 Audest에 로그인해요.", true],
  ["Audest Identity", "회사의 여러 서비스에 Audest 로그인을 붙이고, 서비스마다 누가 들어올지 정해요.", true],
  ["접속 IP 제한", "사무실이나 VPN 같은 정해진 IP에서만 서버를 관리할 수 있게 해요.", true],
  ["인증서 로그인", "회사 컴퓨터에 설치한 인증서로만 로그인하게 할 수 있어요.", true],
  ["기록 내보내기", "감사 기록을 CSV로 받거나 회사의 보안 시스템으로 바로 보내요.", true],
  ["직원 로그아웃", "퇴사자나 잃어버린 노트북이 있으면 모든 기기에서 바로 로그아웃시켜요.", true],
];

export default async function Page() {
  const user = await getUser().catch(() => null);
  return (
    <Shell hero={{ title: "Audest Business", accent: "회사의 서버와 로그인을 한곳에서 관리해요" }}>
      <div className="mx-auto max-w-5xl space-y-16">
        <div className="flex flex-wrap justify-center gap-3">
          <a href="/workspaces" className="rounded-full bg-white px-7 py-3.5 font-bold text-[#05060a] transition hover:-translate-y-0.5">{user ? "워크스페이스 열기" : "워크스페이스 만들기"}</a>
          <a href="#contact" className="rounded-full border border-white/20 px-7 py-3.5 font-semibold transition hover:bg-white/10">기업 도입 문의</a>
        </div>
        <section id="features" className="scroll-mt-24">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">이런 일을 할 수 있어요</h2>
          <div className="stagger mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([t, d, biz]) => (
              <div key={t} className="rounded-3xl border border-line bg-white/[0.03] p-6"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${biz ? "bg-accent/20 text-[#c4b5fd]" : "bg-ok/15 text-ok"}`}>{biz ? "기업" : "누구나"}</span><h3 className="mt-3 text-lg font-bold">{t}</h3><p className="mt-1 text-sm text-muted">{d}</p></div>
            ))}
          </div>
          <p className="mt-5 text-center text-sm text-muted">&apos;누구나&apos; 표시가 있는 기능은 무료예요. 서버 요금은 따로 들어요.</p>
        </section>
        <section id="identity" className="grid scroll-mt-24 items-center gap-8 rounded-3xl border border-line bg-white/[0.02] p-8 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-extrabold">서비스에 로그인을 직접 만들지 않아도 돼요</h2>
            <p className="mt-3 text-muted">Audest Identity는 표준 OpenID Connect를 써요. 이미 쓰는 인증 라이브러리에 주소와 키만 넣으면 이메일, 소셜, 패스키, 2단계 인증까지 갖춘 로그인이 붙어요.</p>
            <a href={docsUrl("/identity")} className="mt-5 inline-block text-sm font-semibold text-[#c4b5fd] hover:text-white">개발 문서 보기 →</a>
          </div>
          <pre className="overflow-x-auto rounded-2xl bg-black/50 p-5 font-mono text-xs leading-relaxed text-white/80">{`// Auth.js 예시
providers: [{
  id: "audest",
  name: "Audest",
  type: "oidc",
  issuer: "https://accounts.audest.kr",
  clientId: process.env.AUDEST_ID,
  clientSecret: process.env.AUDEST_SECRET,
}]`}</pre>
        </section>
        <section id="contact" className="mx-auto max-w-2xl scroll-mt-24">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">기업 도입 문의</h2>
          <p className="mt-3 text-center text-muted">필요한 기능과 인원을 적어 주시면 요금과 시작하는 방법을 이메일로 알려 드려요.</p>
          <Inquiry />
        </section>
      </div>
    </Shell>
  );
}
