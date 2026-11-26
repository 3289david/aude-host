import { redirect } from "next/navigation";

/** 예전 "내 사양" 주소: 이제 "내 서버" 한 곳에서 사양과 서버를 함께 본다 */
export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { new: n } = await searchParams;
  redirect(n ? `/servers?new=${encodeURIComponent(n)}` : "/servers");
}
