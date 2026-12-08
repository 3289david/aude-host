import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { OrderFlow } from "./OrderFlow";

export const metadata = { title: "서버 주문" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // 로그인 전이면 고르기 전에 가입부터: 가입이 끝나면 이 주문 화면으로 돌아온다
  if (!(await getUser())) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(await searchParams)) if (typeof v === "string") q.set(k, v);
    redirect(`/register?next=${encodeURIComponent(`/order${q.size ? `?${q}` : ""}`)}`);
  }
  // 큰 제목 없이 바로 단계로 (단계마다 제목이 있다)
  return <Shell><Suspense><OrderFlow /></Suspense></Shell>;
}
