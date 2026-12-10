import { notFound } from "next/navigation";
import Link from "next/link";
import { db, t, sql } from "@aude/db";

export const dynamic = "force-dynamic";

async function find(slug: string) {
  const [s] = await db.select({ name: t.servers.name, features: t.servers.features }).from(t.servers).where(sql`${t.servers.features}->'map'->>'slug' = ${slug}`).limit(1);
  return s && s.features.map?.public ? s : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const s = await find((await params).slug);
  return { title: s ? `${s.name} 실시간 지도` : "지도" };
}

/** 공개 실시간 지도: 화면 전체에 BlueMap (우리 주소로 감싸서 https 로 보여 준다) */
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await find(slug);
  if (!s) notFound();
  const ready = s.features.map?.state === "ON";
  return (
    <div className="theme-dark fixed inset-0 flex flex-col bg-[#05060a] text-white">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4">
        <div className="flex min-w-0 items-center gap-2"><i className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400" /><b className="truncate">{s.name}</b><span className="hidden text-sm text-white/50 sm:inline">실시간 지도</span></div>
        <Link href="/" className="text-sm text-white/50 hover:text-white">Audest Hosting</Link>
      </header>
      {ready ? <iframe src={`/api/map/${slug}/`} title={`${s.name} 지도`} className="min-h-0 w-full flex-1 border-0" allow="fullscreen" />
        : <div className="grid flex-1 place-items-center p-6 text-center text-white/60">지도를 준비하고 있어요.<br />서버를 켜면 몇 분 뒤에 보여요.</div>}
    </div>
  );
}
