import Link from "next/link";
import { Shell } from "@/components/Shell";
import { ShareButtons } from "@/components/ShareButtons";
import { publicReviews, reviewStats, type PublicReview } from "@aude/core/reviews";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "이용 후기 · 고객 사례", description: "Audest Hosting 으로 마인크래프트 서버, 디스코드 봇, 웹사이트를 운영하는 실제 이용자들의 후기와 사례.",
  openGraph: { title: "Audest Hosting 이용 후기", description: "서버를 만든 회원만 쓰는 실제 후기", images: [{ url: "/og/reviews.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/og/reviews.png"] },
};

const ymd = (d: Date) => `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
const Stars = ({ n }: { n: number }) => <span className="text-[#ffd166]" aria-label={`별 ${n}개`}>{"★".repeat(n)}<span className="text-white/15">{"★".repeat(5 - n)}</span></span>;

function Who({ r }: { r: PublicReview }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
      <b className="text-white/90">{r.name}</b>
      {r.uses.slice(0, 2).map((u) => <span key={u} className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-xs">{u}</span>)}
      {r.since && <span className="text-xs">{ymd(r.since)}부터 이용</span>}
    </div>
  );
}

export default async function Page() {
  const [list, stats] = await Promise.all([publicReviews({ limit: 60 }).catch(() => []), reviewStats().catch(() => ({ count: 0, average: 0 }))]);
  const cases = list.filter((r) => r.featured && r.story);
  const rest = list.filter((r) => !(r.featured && r.story));
  return (
    <Shell hero={{ title: "이용 후기", accent: "직접 써 본 분들이 남긴 후기예요" }}>
      {stats.count > 0 && (
        <div className="mx-auto mb-12 flex max-w-3xl flex-wrap items-center justify-center gap-x-10 gap-y-3 text-center">
          <div><div className="text-4xl font-extrabold">{stats.average.toFixed(1)}</div><Stars n={Math.round(stats.average)} /></div>
          <div><div className="text-4xl font-extrabold">{stats.count}</div><div className="text-sm text-muted">개의 후기</div></div>
        </div>
      )}

      {cases.length > 0 && (
        <section className="mx-auto max-w-5xl">
          <h2 className="mb-4 text-sm font-semibold tracking-widest text-muted">고객 사례</h2>
          <div className="grid gap-5 md:grid-cols-2">
            {cases.map((r) => (
              <article key={r.id} className="flex flex-col rounded-3xl border border-accent/30 bg-[radial-gradient(120%_80%_at_0%_0%,rgba(139,92,246,.18),transparent)] p-7">
                {r.label && <div className="text-sm font-bold text-accent">{r.label}</div>}
                <p className="mt-2 text-xl font-extrabold leading-snug">&ldquo;{r.body}&rdquo;</p>
                <p className="mt-4 flex-1 whitespace-pre-wrap leading-relaxed text-white/75">{r.story}</p>
                <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/10 pt-4"><Who r={r} /><Stars n={r.rating} /></div>
              </article>
            ))}
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <section className="mx-auto mt-14 max-w-5xl first:mt-0">
          {cases.length > 0 && <h2 className="mb-4 text-sm font-semibold tracking-widest text-muted">모든 후기</h2>}
          <div className="columns-1 gap-4 md:columns-2 lg:columns-3">
            {rest.map((r) => (
              <article key={r.id} className="mb-4 break-inside-avoid rounded-3xl border border-line bg-white/[0.03] p-6">
                <Stars n={r.rating} />
                <p className="mt-3 whitespace-pre-wrap leading-relaxed text-white/90">{r.body}</p>
                {r.label && <p className="mt-2 text-sm text-accent">{r.label}</p>}
                <div className="mt-4"><Who r={r} /></div>
              </article>
            ))}
          </div>
        </section>
      )}

      {list.length === 0 && (
        <div className="mx-auto max-w-xl rounded-3xl border border-line bg-white/[0.03] px-6 py-12 text-center">
          <div className="text-3xl text-white/20">★★★★★</div>
          <p className="mt-4 text-lg font-bold">아직 올라온 후기가 없어요.</p>
          <p className="mt-2 text-muted">서버를 써 보셨다면 대시보드에서 첫 후기를 남겨 주세요.</p>
        </div>
      )}

      <div className="mx-auto mt-14 max-w-3xl text-center">
        <p className="text-sm text-muted">후기는 서버를 실제로 만든 회원만 쓸 수 있고, 운영자가 확인한 뒤 올라가요. 욕설 · 광고 · 개인정보가 담긴 글만 빼고 그대로 올려요.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/dashboard" className="rounded-full bg-white px-6 py-3 font-bold text-[#05060a]">후기 남기기</Link>
          <Link href="/register" className="rounded-full border border-line px-6 py-3 font-bold hover:border-accent">무료로 시작하기</Link>
        </div>
        <ShareButtons url="/reviews" text="Audest Hosting 이용 후기" className="mt-6 justify-center" />
      </div>
    </Shell>
  );
}
