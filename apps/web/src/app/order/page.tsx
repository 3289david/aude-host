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
  return <Shell hero={{ title: "서버 고르고,", accent: "바로 시작." }}><Suspense><OrderFlow /></Suspense></Shell>;
}
