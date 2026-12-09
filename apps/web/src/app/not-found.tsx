import Link from "next/link";
import { Shell } from "@/components/Shell";

export const metadata = { title: "페이지를 찾을 수 없어요" };
export default function NotFound() {
  return (
    <Shell>
      <div className="mx-auto max-w-md py-16 text-center">
        <div className="text-6xl font-extrabold text-accent/60">404</div>
        <h1 className="mt-4 text-2xl font-extrabold">페이지를 찾을 수 없어요</h1>
        <p className="mt-2 text-muted">주소가 바뀌었거나 지워진 페이지예요.</p>
        <div className="mt-8 flex justify-center gap-2">
          <Link href="/" className="rounded-full bg-white px-6 py-3 text-sm font-bold text-[#05060a]">처음으로</Link>
          <Link href="/support" className="rounded-full border border-line px-6 py-3 text-sm font-semibold">고객지원</Link>
        </div>
      </div>
    </Shell>
  );
}
