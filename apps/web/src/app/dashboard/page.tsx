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
      title: `안녕하세요, ${u.name}님`, accent: "내 서버를 한눈에 볼 수 있어요",
      actions: <>
        <Link href="/order" className="rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#05060a] transition hover:-translate-y-px">+ 서버 받기</Link>
      </>,
    }}>
      <Dashboard />
    </Shell>
  );
}
