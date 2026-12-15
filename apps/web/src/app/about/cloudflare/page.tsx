import Link from "next/link";
import { Shell } from "@/components/Shell";

export const metadata = {
  title: "Cloudflare vs Audest",
  description: "Cloudflare 와 Audest 는 무엇이 같고 무엇이 다른지, 어떤 경우에 어느 쪽이 맞는지 정리했어요. Audest 의 도메인 기능은 Cloudflare 네트워크 위에서 돌아가요.",
};

type Cell = { v: "yes" | "part" | "no"; note?: string };
const Y = (note?: string): Cell => ({ v: "yes", note });
const P = (note?: string): Cell => ({ v: "part", note });
const N = (note?: string): Cell => ({ v: "no", note });

const ROWS: { group: string; items: [string, Cell, Cell][] }[] = [
  { group: "도메인 · DNS", items: [
    ["DNS 관리", Y("무료"), Y("Cloudflare DNS 를 그대로 써요")],
    ["도메인 사기", P("Cloudflare Registrar. 지원하는 도메인 끝(TLD)이 정해져 있어요"), Y("OpenProvider 로 등록, 원화로 결제")],
    ["DNSSEC", Y(), Y("버튼 하나로 켜요")],
    ["리디렉션 규칙", Y(), Y("10개까지 만들 수 있어요")],
  ] },
  { group: "보안", items: [
    ["웹사이트 디도스 막기 · IP 숨기기", Y("프록시(주황 구름)"), Y("같은 Cloudflare 프록시")],
    ["방화벽 (IP · 나라 · 경로)", Y("WAF 사용자 규칙"), Y("Cloudflare 규칙을 대신 만들어 줘요")],
    ["요청 속도 제한 · 봇 막기", Y(), Y()],
    ["게임 서버(마인크래프트 등) 공격 막기", P("Spectrum: 유료 플랜부터"), Y("Audefend, 모든 서버에 추가 요금 없이 들어 있어요")],
  ] },
  { group: "서버", items: [
    ["게임 · 봇 · DB 서버 호스팅", N("Workers · Pages 같은 코드 실행 플랫폼 중심"), Y("마크 서버 하나는 무료, 유료는 한 달 500원부터")],
    ["웹사이트 올리기", Y("Pages"), Y("zip 올리기 · GitHub 자동 배포")],
    ["서버가 멈추면 AI 가 이유를 메일로 알려 주기", N(), Y()],
    ["디스코드에서 서버 관리하기", N(), Y("콘솔 명령 · 로그 · 백업")],
  ] },
  { group: "메일", items: [
    ["내 도메인으로 메일 받기 (전달)", Y("Email Routing"), Y("Cloudflare Email Routing 을 그대로 써요")],
    ["내 도메인으로 메일 보내기", P("받기 전달이 중심"), Y("DKIM · SPF · DMARC 자동, 하루 200통")],
  ] },
  { group: "팀 · 기업", items: [
    ["멤버 · 역할 · 감사 기록", Y(), Y("워크스페이스")],
    ["회사 SSO 로그인", P("플랜에 따라 달라요"), Y("기업 고객이 쓸 수 있어요 (Google Workspace · Microsoft · Okta)")],
    ["2단계 인증 필수", Y(), Y("모든 워크스페이스")],
    ["IP 허용 목록", Y(), Y("기업 고객이 쓸 수 있어요")],
    ["내 서비스에 로그인 붙이기 (OpenID Connect)", P("Access 로 앱 앞에 로그인을 둬요"), Y("Audest Identity, 기업 고객")],
    ["인증서 · 패스키 로그인", P("패스키 등 플랜에 따라"), Y("패스키는 누구나, 인증서는 기업 고객")],
  ] },
  { group: "쓰기 편함", items: [
    ["결제 통화", P("주로 달러 · 카드"), Y("원화 · 카드 · 무통장 · 포인트")],
    ["대표번호로 AI 전화 · 문자 상담, 문자로 서버 켜고 끄기", N(), Y("070-5237-0764")],
    ["한국어 채팅 고객지원", P("플랜에 따라 달라요"), Y()],
  ] },
];

const mark = (c: Cell) => (
  <span className="flex items-start gap-2">
    <span className={c.v === "yes" ? "text-ok" : c.v === "part" ? "text-warn" : "text-white/30"}>{c.v === "yes" ? "●" : c.v === "part" ? "◐" : "○"}</span>
    <span className="text-sm text-white/80">{c.note ?? (c.v === "yes" ? "있어요" : c.v === "part" ? "일부" : "없어요")}</span>
  </span>
);

export default function Page() {
  return (
    <Shell hero={{ title: "Cloudflare vs Audest", accent: "무엇이 같고 무엇이 다른지 알려 드려요" }}>
      <div className="mx-auto max-w-5xl space-y-14">
        <section className="reveal mx-auto max-w-3xl rounded-3xl border border-accent/40 bg-accent/10 p-6 text-center">
          <p className="text-[15px] leading-relaxed text-white/85">
            먼저 알려 드릴게요. <b>Audest 의 도메인 · DNS · 웹 보안 기능은 Cloudflare 네트워크 위에서 돌아가요.</b>
            그래서 웹사이트를 지키는 힘은 같고, 다른 점은 <b>무엇을 한곳에서 하느냐</b>와 <b>얼마나 쉽게 하느냐</b>예요.
          </p>
        </section>

        <section className="reveal overflow-hidden rounded-3xl border border-line">
          <div className="hidden grid-cols-[1.3fr_1fr_1fr] gap-4 bg-white/[0.04] px-5 py-3 text-sm font-bold sm:grid">
            <span>기능</span><span>Cloudflare</span><span className="text-[#c4b5fd]">Audest</span>
          </div>
          {ROWS.map((g) => (
            <div key={g.group}>
              <div className="border-t border-line bg-white/[0.02] px-5 py-2 text-xs font-bold tracking-wide text-muted">{g.group}</div>
              {g.items.map(([name, cf, au]) => (
                <div key={name} className="grid grid-cols-1 gap-2 border-t border-line px-5 py-3 sm:grid-cols-[1.3fr_1fr_1fr] sm:gap-4">
                  <span className="font-semibold">{name}</span>
                  <span className="sm:hidden text-xs text-muted">Cloudflare</span>{mark(cf)}
                  <span className="sm:hidden text-xs text-[#c4b5fd]">Audest</span>{mark(au)}
                </div>
              ))}
            </div>
          ))}
        </section>

        <section className="stagger grid gap-4 sm:grid-cols-2">
          <div className="rounded-3xl border border-line bg-white/[0.03] p-6">
            <div className="text-lg font-bold">Cloudflare 가 더 맞는 경우</div>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              <li>· 아주 큰 트래픽을 받는 서비스라서 엔터프라이즈 계약과 전담 지원이 필요할 때</li>
              <li>· Workers 로 엣지에서 코드를 직접 돌리는 개발을 할 때</li>
              <li>· 사내 접근 제어(Zero Trust)처럼 Cloudflare 만의 상품이 필요할 때</li>
            </ul>
          </div>
          <div className="rounded-3xl border border-accent/40 bg-accent/10 p-6">
            <div className="text-lg font-bold">Audest 가 더 맞는 경우</div>
            <ul className="mt-3 space-y-2 text-sm text-white/80">
              <li>· 게임 · 봇 서버와 도메인, 공격 막기를 한 화면에서 하고 싶을 때</li>
              <li>· 영어 메뉴 대신 쉬운 한국어로, 원화로 결제하고 싶을 때</li>
              <li>· 팀원과 함께 서버를 관리하면서 역할 · 기록 · SSO 가 필요할 때</li>
              <li>· 컴퓨터 없이 문자나 디스코드로 서버를 켜고 끄고 싶을 때</li>
            </ul>
          </div>
        </section>

        <section className="reveal text-center">
          <div className="flex flex-wrap justify-center gap-3">
            <Link href="/order?mode=free&line=MINECRAFT" className="rounded-full bg-white px-7 py-3.5 font-bold text-[#05060a] transition hover:-translate-y-0.5">무료 서버 받기</Link>
            <Link href="/domains" className="rounded-full border border-white/20 px-7 py-3.5 font-semibold transition hover:bg-white/10">도메인 연결하기</Link>
          </div>
          <p className="mx-auto mt-6 max-w-2xl text-xs text-white/40">
            2026년 12월 기준으로 정리했어요. Cloudflare 의 기능 · 플랜 · 가격은 바뀔 수 있으니 정확한 내용은 Cloudflare 공식 사이트에서 확인해 주세요.
            Cloudflare 는 Cloudflare, Inc. 의 상표이고, Audest 는 Cloudflare 와 제휴 · 보증 관계가 아니에요.
          </p>
        </section>
      </div>
    </Shell>
  );
}
