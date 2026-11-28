import { redirect } from "next/navigation";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Dashboard } from "./Dashboard";

export const metadata = { title: "대시보드" };
export default async function Page() {
  const u = await getUser();
  if (!u) redirect("/login?next=/dashboard");
  return (
    <Shell wide>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold tracking-tight">안녕하세요, {u.name}님</h1>
        <div className="flex gap-2">
          <Link href="/servers?new=MINECRAFT" className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#05060a] transition hover:-translate-y-px">+ 서버 만들기</Link>
          <Link href="/order?mode=pool" className="rounded-full border border-white/20 px-5 py-2.5 text-sm font-semibold transition hover:bg-white/10">사양 구매</Link>
        </div>
      </div>
      <Dashboard />
    </Shell>
  );
}
