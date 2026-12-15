import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { AuthForm } from "@/components/AuthForm";
import { getUser } from "@/lib/session";
import { nextUrl } from "@/lib/hosts";
import { socialOn } from "@/lib/social";

export const metadata = { title: "로그인" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; force?: string }> }) {
  const { next, force } = await searchParams;
  // 이미 로그인했으면 가려던 곳(없으면 대시보드)으로. 서비스가 다시 로그인하라고 했으면(force) 화면을 보여 준다
  if (!force && (await getUser().catch(() => null))) redirect(nextUrl(next));
  return <Shell><AuthForm mode="login" go={nextUrl(next)} social={{ kakao: socialOn("kakao"), naver: socialOn("naver") }} /></Shell>;
}
