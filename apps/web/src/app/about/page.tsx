import Link from "next/link";
import { Shell } from "@/components/Shell";
import { COMPANY, COMPANY_LINE } from "@/lib/company";

export const metadata = {
  title: "Audest 소개",
  description: "Lab Audest 가 만드는 Audest 는 서버 호스팅, 도메인, 공격 막기, 팀 관리를 한곳에서 쉽게 쓰는 서비스예요.",
};

const PILLARS = [
  { img: "/img/thumb/minecraft.webp", title: "서버", text: "게임, 봇, 웹사이트를 24시간 켜 둬요." },
  { img: "/img/shield/hero.webp", title: "보안", text: "서버와 웹사이트로 오는 공격을 막아요." },
  { img: "/img/landing/domain.webp", title: "도메인", text: "도메인을 사고 메일까지 써요." },
  { img: "/img/apps.webp", title: "팀 · 회사", text: "팀원과 역할을 나눠 관리해요." },
];

const PRINCIPLES = [
  ["쉬운 말로 설명해요", "개발자가 아니어도 쓸 수 있어요."],
  ["숨은 요금이 없어요", "자동 결제는 켤 때만 해요."],
  ["내 데이터는 내가 관리해요", "언제든 파일로 받고 지울 수 있어요."],
  ["언제 물어봐도 답해요", "전화, 문자, 채팅으로 물어보세요."],
];

export default function Page() {
  return (
    <Shell hero={{ title: "Audest", accent: "서버와 도메인을 쉽게 쓸 수 있어요" }}>
      <div className="mx-auto max-w-5xl space-y-20">
        <section className="reveal mx-auto max-w-3xl text-center">
          <p className="text-lg leading-relaxed text-white/80">
            Audest는 <b>Lab Audest</b>가 만드는 서비스예요.
          </p>
        </section>

        <section className="stagger grid gap-4 sm:grid-cols-2">
          {PILLARS.map((p) => (
            <div key={p.title} className="flex gap-4 rounded-3xl border border-line bg-white/[0.03] p-5 transition hover:-translate-y-0.5 hover:border-accent/50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.img} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover" loading="lazy" />
              <div><div className="text-lg font-bold">{p.title}</div><p className="mt-1 text-sm text-muted">{p.text}</p></div>
            </div>
          ))}
        </section>

        <section className="reveal">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">이렇게 만들어요</h2>
          <div className="stagger mt-8 grid gap-3 sm:grid-cols-2">
            {PRINCIPLES.map(([t, d]) => (
              <div key={t} className="rounded-2xl border border-line bg-white/[0.02] p-5"><div className="font-bold">{t}</div><p className="mt-1 text-sm text-muted">{d}</p></div>
            ))}
          </div>
        </section>

        <section className="reveal grid gap-4 sm:grid-cols-3">
          <Link href="/about/cloudflare" className="group rounded-3xl border border-accent/40 bg-accent/10 p-6 transition hover:-translate-y-0.5">
            <div className="text-xs font-bold text-[#c4b5fd]">비교</div>
            <div className="mt-1 text-xl font-extrabold">Cloudflare vs Audest <span className="inline-block transition group-hover:translate-x-1">→</span></div>
            <p className="mt-2 text-sm text-muted">기능을 비교했어요.</p>
          </Link>
          <Link href="/pricing" className="group rounded-3xl border border-line bg-white/[0.03] p-6 transition hover:-translate-y-0.5 hover:border-accent/50">
            <div className="text-xs font-bold text-muted">가격</div>
            <div className="mt-1 text-xl font-extrabold">요금제 보기 <span className="inline-block transition group-hover:translate-x-1">→</span></div>
            <p className="mt-2 text-sm text-muted">한 달 500원부터예요.</p>
          </Link>
          <Link href="/shield" className="group rounded-3xl border border-line bg-white/[0.03] p-6 transition hover:-translate-y-0.5 hover:border-accent/50">
            <div className="text-xs font-bold text-muted">보안</div>
            <div className="mt-1 text-xl font-extrabold">Audefend <span className="inline-block transition group-hover:translate-x-1">→</span></div>
            <p className="mt-2 text-sm text-muted">공격을 막는 방법이에요.</p>
          </Link>
        </section>

        <section className="reveal rounded-3xl border border-line bg-white/[0.02] p-6 text-sm">
          <h2 className="text-lg font-bold">연락하기</h2>
          <ul className="mt-3 space-y-1.5 text-muted">
            <li>대표번호 <b className="text-white">070-5237-0764</b> · AI 상담원이 전화와 문자로 답해요</li>
            <li>고객지원 채팅 · 문의: <Link href="/support" className="text-[#c4b5fd]">대시보드 › 고객지원</Link></li>
            <li>디스코드: <a href={COMPANY.discord} className="text-[#c4b5fd]" target="_blank" rel="noopener noreferrer">Audest 커뮤니티</a></li>
          </ul>
          <p className="mt-4 text-xs text-white/40">운영: Lab Audest · {COMPANY_LINE}</p>
        </section>
      </div>
    </Shell>
  );
}
