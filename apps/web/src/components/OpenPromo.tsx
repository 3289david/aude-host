"use client";
import Link from "next/link";
import { useApi } from "@/components/ui";

type Open = { maxKrw: number; until: string; state: "ok" | "phone" | "used" } | null;

/** 체험 기간 혜택: 첫 유료 서버 1개월 무료. 받을 수 있는 사람에게만 보인다 */
export function OpenPromo({ category }: { category?: string | null }) {
  const q = useApi<{ open: Open }>("/api/me/events"), o = q.data?.open;
  if (!o || o.state === "used") return null;
  const end = new Date(new Date(o.until).getTime() - 1).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" });
  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-accent/50 bg-accent/10 p-5 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <h3 className="break-keep text-lg font-extrabold">체험 기간이라 첫 유료 서버가 1개월 무료예요</h3>
        <p className="mt-1 break-keep text-sm text-muted">30일 {o.maxKrw.toLocaleString("ko-KR")}원 이하 서버를 {end}까지 받을 수 있어요.{o.state === "phone" ? " 먼저 휴대폰을 인증해 주세요." : ""}</p>
      </div>
      <Link href={o.state === "phone" ? "/account" : `/order?mode=pool&line=${category ?? "MINECRAFT"}`} className="shrink-0 rounded-full bg-white px-6 py-3 text-center text-sm font-bold text-[#05060a]">{o.state === "phone" ? "휴대폰 인증" : "무료로 받기"}</Link>
    </section>
  );
}
