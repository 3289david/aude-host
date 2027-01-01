"use client";
import Link from "next/link";
import { useApi } from "@/components/ui";

type Open = { maxKrw: number; launched: boolean; state: "ok" | "phone" | "used" } | null;

/** 체험 기간에 가입한 사람의 혜택: 첫 유료 서버 1개월 무료. 서버를 열기 전에는 안내만 한다 */
export function OpenPromo({ category }: { category?: string | null }) {
  const q = useApi<{ open: Open }>("/api/me/events"), o = q.data?.open;
  if (!o || o.state === "used") return null;
  const phone = o.state === "phone", max = o.maxKrw.toLocaleString("ko-KR");
  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-accent/50 bg-accent/10 p-5 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <h3 className="break-keep text-lg font-extrabold">{o.launched ? "첫 유료 서버를 1개월 무료로 쓸 수 있어요" : "서버가 열리면 1개월 무료로 쓸 수 있어요"}</h3>
        <p className="mt-1 break-keep text-sm text-muted">{o.launched ? `30일 ${max}원 이하 서버를 고르면 0원이 돼요.` : `지금은 체험 기간이라 서버는 아직 만들 수 없어요. 첫 유료 서버는 ${max}원 이하까지 무료예요.`}{phone ? " 먼저 휴대폰을 인증해 주세요." : ""}</p>
      </div>
      <Link href={phone ? "/account" : o.launched ? `/order?mode=pool&line=${category ?? "MINECRAFT"}` : "/trial"} className="shrink-0 rounded-full bg-white px-6 py-3 text-center text-sm font-bold text-[#05060a]">{phone ? "휴대폰 인증" : o.launched ? "무료로 받기" : "안내 보기"}</Link>
    </section>
  );
}
