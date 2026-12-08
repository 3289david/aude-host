import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { ServersView } from "./ServersView";

export const metadata = { title: "내 서버" };
export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { new: n } = await searchParams;
  const u = await getUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(n ? `/servers?new=${n}` : "/servers")}`);
  // 큰 제목 없이 바로 서버 목록 (작은 제목은 목록 위에)
  return <Shell wide><Suspense><ServersView /></Suspense></Shell>;
}
