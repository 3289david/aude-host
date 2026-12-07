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
    <Shell wide hero={{
      title: `안녕하세요, ${u.name}님`, accent: "오늘도 잘 돌아가는 중.",
      actions: <>
        <Link href="/servers?new=MINECRAFT" className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#05060a] transition hover:-translate-y-px">+ 서버 만들기</Link>
        <Link href="/order?mode=pool" className="rounded-full border border-white/20 px-6 py-3 text-sm font-semibold transition hover:bg-white/10">유료 서버 구매</Link>
      </>,
    }}>
      <Dashboard />
    </Shell>
  );
}
