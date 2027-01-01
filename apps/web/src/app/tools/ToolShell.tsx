import { StartText } from "@/components/StartText";
import Link from "next/link";
import { TOOLS } from "./list";

/** 도구 페이지 아래: 다른 도구 + 무료 서버 안내 */
export function MoreTools({ current }: { current: string }) {
  return (
    <div className="mx-auto mt-16 max-w-5xl">
      <h2 className="mb-3 text-sm font-semibold tracking-widest text-muted">다른 무료 도구</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TOOLS.filter((x) => x.href !== current).map((x) => (
          <Link key={x.href} href={x.href} className="rounded-2xl border border-line bg-white/[0.03] p-4 transition hover:-translate-y-0.5 hover:border-accent/60">
            <div className="font-bold">{x.title}</div><div className="mt-1 text-sm text-muted">{x.desc}</div>
          </Link>
        ))}
      </div>
      <div className="mt-8 rounded-3xl border border-accent/30 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(139,92,246,.2),transparent)] p-6 text-center">
        <div className="text-lg font-extrabold"><StartText early="지금 가입하면 첫 달이 무료예요. 혜택은 서버가 열리면 바로 쓸 수 있어요.">마크 서버는 무료로 만들 수 있어요.</StartText></div>
        <Link href="/register" className="mt-4 inline-block rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#05060a]"><StartText>무료 서버 받기</StartText></Link>
      </div>
    </div>
  );
}
