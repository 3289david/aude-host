import Link from "next/link";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { TOOLS } from "./list";

export const metadata = {
  title: "무료 도구",
  description: "마크 서버 상태 확인, 색깔 글자 만들기, 서버 사양 계산기, 디스코드 임베드 만들기, 도메인 · 포트 확인. 가입 없이 무료.",
  openGraph: { title: "Audest Hosting 무료 도구", description: "마크 서버 상태 확인 · 색깔 글자 · 사양 계산기 · 디스코드 임베드 · 도메인 확인", images: [{ url: "/og/default.png", width: 1200, height: 630 }] },
};

export default async function Page() {
  const user = await getUser().catch(() => null);
  return (
    <Shell wide hero={{ title: "무료 도구", accent: "가입하지 않아도 쓸 수 있어요" }}>
      <div className="mx-auto grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map((x) => (
          <Link key={x.href} href={x.href} className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-white/[0.03] transition hover:-translate-y-1 hover:border-accent/60">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={x.img} alt="" loading="lazy" className="aspect-[16/9] w-full object-cover" />
            <div className="flex-1 p-5"><h2 className="text-xl font-extrabold group-hover:text-accent">{x.title}</h2><p className="mt-1.5 text-sm text-muted">{x.desc}</p></div>
          </Link>
        ))}
        <Link href={user ? "/servers" : "/register"} className="group flex flex-col justify-between rounded-3xl border border-dashed border-line p-6 transition hover:border-accent/60">
          <div><div className="text-xs font-bold text-accent">회원 전용</div><h2 className="mt-1 text-xl font-extrabold">마크 서버 아이콘 · MOTD</h2><p className="mt-1.5 text-sm text-muted">서버 화면 → 월드 → MOTD · 아이콘에서 색깔 소개 문구와 아이콘(AI 로 그리기 포함)을 바로 넣어요.</p></div>
          <span className="mt-4 text-sm font-semibold text-accent">{user ? "내 서버로 →" : "무료로 가입하기 →"}</span>
        </Link>
      </div>
    </Shell>
  );
}
