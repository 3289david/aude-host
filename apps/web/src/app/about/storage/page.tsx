import { Shell } from "@/components/Shell";
import { STORAGE_PRICE } from "@aude/core/s3/price";
import { Price } from "./Price";
import { docsUrl, s3Url } from "@aude/core/env";

export const metadata = { title: "저장소", description: "AWS S3와 호환되는 파일 저장소예요. 쓰던 도구를 그대로 연결해요." };
const F = [["S3 호환", "AWS SDK와 CLI를 그대로 써요."], ["큰 파일", "나눠 올리고 이어 받아요."], ["공유 링크", "기한이 있는 링크를 만들어요."], ["공개 저장소", "사이트의 사진을 바로 보여 줘요."], ["권한 나누기", "키마다 저장소와 권한을 정해요."], ["자동 삭제", "오래된 파일을 알아서 지워요."]];
export default function Page() {
  return (
    <Shell hero={{ title: "저장소", accent: "S3와 호환되는 저장소예요" }}>
      <div className="mx-auto max-w-5xl space-y-16">
        <div className="text-center"><div className="flex justify-center gap-3"><a href="/storage" className="rounded-full bg-white px-7 py-3.5 font-bold text-[#05060a] transition hover:-translate-y-0.5">무료로 시작</a><a href={docsUrl("/storage")} className="rounded-full border border-white/20 px-7 py-3.5 font-semibold transition hover:bg-white/10">개발 문서</a></div><p className="mt-4 text-sm text-muted">{STORAGE_PRICE.freeGb}GB까지 무료예요</p></div>
        <section id="features" className="stagger grid scroll-mt-24 gap-4 sm:grid-cols-2 lg:grid-cols-3">{F.map(([t, d]) => <div key={t} className="rounded-3xl border border-line bg-white/[0.03] p-6"><h2 className="text-lg font-bold">{t}</h2><p className="mt-1 text-sm text-muted">{d}</p></div>)}</section>
        <Price />
        <section id="api" className="grid scroll-mt-24 items-center gap-8 rounded-3xl border border-line bg-white/[0.02] p-8 lg:grid-cols-[1fr_1.4fr]"><h2 className="text-2xl font-extrabold">주소만 바꾸면 돼요</h2><pre className="overflow-x-auto rounded-2xl bg-black/50 p-5 font-mono text-xs leading-relaxed text-white/80">{`new S3Client({\n  endpoint: "${s3Url()}",\n  region: "auto",\n  forcePathStyle: true,\n  credentials,\n});`}</pre></section>
      </div>
    </Shell>
  );
}
