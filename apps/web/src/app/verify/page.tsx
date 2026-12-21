import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { safeNext } from "@aude/core/safeNext";
import { VerifySteps } from "@/components/VerifyGate";

export const metadata = { title: "인증" };
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (!(await getUser())) redirect(await backTo("/verify", { next }));
  return <Shell><VerifySteps next={safeNext(next, "/dashboard")} /></Shell>;
}
