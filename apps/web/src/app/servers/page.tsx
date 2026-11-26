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
  return <Shell wide hero={{ title: "내 서버", accent: "한 곳에서 관리." }}><Suspense><ServersView /></Suspense></Shell>;
}
