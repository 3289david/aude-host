import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { AuthForm } from "@/components/AuthForm";
import { getUser } from "@/lib/session";

export const metadata = { title: "회원가입" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  // 이미 로그인했으면 가려던 곳(없으면 대시보드)으로
  if (await getUser().catch(() => null)) {
    const next = (await searchParams).next;
    redirect(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
  }
  return <Shell><AuthForm mode="register" /></Shell>;
}
