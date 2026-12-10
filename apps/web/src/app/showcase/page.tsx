import Link from "next/link";
import { Shell } from "@/components/Shell";
import { listShowcase } from "@aude/core/showcase";
import { ShareButtons } from "@/components/ShareButtons";
import { ShowcaseGrid } from "./ShowcaseGrid";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "서버 둘러보기",
  description: "Audest Hosting 에서 돌아가는 마인크래프트 서버들. 지금 접속자 수를 보고 바로 들어가 보세요.",
  openGraph: { title: "서버 둘러보기 | Audest Hosting", description: "같이 놀 마크 서버를 찾아보세요. 지금 접속자 수까지 한눈에.", images: [{ url: "/og/showcase.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/og/showcase.png"] },
};

export default async function Page() {
  const list = (await listShowcase().catch(() => [])).map(({ id: _id, ...x }) => x);
  const online = list.filter((s) => s.status).length;
  const players = list.reduce((n, s) => n + (s.status?.online ?? 0), 0);
  return (
    <Shell wide hero={{ title: "서버 둘러보기", accent: "같이 놀 서버를 찾아보세요" }}>
      <div className="mx-auto max-w-6xl">
        {list.length > 0 && (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex gap-8">
              <div><div className="text-3xl font-extrabold">{online}</div><div className="text-sm text-muted">켜져 있는 서버</div></div>
              <div><div className="text-3xl font-extrabold text-[#a3e68c]">{players}</div><div className="text-sm text-muted">지금 접속 중</div></div>
            </div>
            <ShareButtons url="/showcase" text="Audest Hosting 마크 서버 둘러보기" />
          </div>
        )}
        {list.length > 0 ? <ShowcaseGrid list={list} /> : (
          <div className="mx-auto max-w-xl rounded-3xl border border-line bg-white/[0.03] px-6 py-12 text-center">
            <p className="text-lg font-bold">아직 올라온 서버가 없어요.</p>
            <p className="mt-2 text-muted">첫 번째로 올려 보세요. 서버 관리 → 홍보 · 상태 페이지에서 켤 수 있어요.</p>
          </div>
        )}
        <div className="mt-14 rounded-3xl border border-accent/30 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(139,92,246,.2),transparent)] p-7 text-center md:p-10">
          <h2 className="text-2xl font-extrabold md:text-3xl">내 서버도 여기에 올릴 수 있어요</h2>
          <p className="mt-2 text-muted">마크 서버는 무료로 열 수 있어요. 만들고 나서 서버 관리 → 홍보 · 상태 페이지에서 켜면 바로 올라가요.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/register" className="rounded-full bg-white px-6 py-3 font-bold text-[#05060a]">무료 서버 받기</Link>
            <Link href="/servers" className="rounded-full border border-line px-6 py-3 font-bold hover:border-accent">내 서버 올리기</Link>
          </div>
        </div>
      </div>
    </Shell>
  );
}
