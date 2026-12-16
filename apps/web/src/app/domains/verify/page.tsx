import { mailClaimInfo } from "@aude/core/domainVerify";
import { Shell } from "@/components/Shell";
import { Approve } from "./Approve";

export const metadata = { title: "도메인 연결 승인", robots: { index: false }, referrer: "no-referrer" as const };
/** 관리자 메일로 받은 링크. 여는 것만으로는 승인되지 않는다 */
export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string; t?: string }> }) {
  const { c = "", t = "" } = await searchParams, info = await mailClaimInfo(String(c), String(t)).catch(() => null);
  return <Shell plain>{info ? <Approve c={String(c)} t={String(t)} {...info} /> : <div className="mx-auto max-w-md py-16 text-center"><h1 className="text-2xl font-extrabold">링크가 만료됐거나 이미 썼어요</h1><p className="mt-2 text-muted">필요하면 메일을 다시 보내 달라고 해 주세요.</p></div>}</Shell>;
}
