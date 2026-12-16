import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { domainPrices } from "@aude/core/registrar";
import { Buy } from "./Buy";

export const metadata = { title: "도메인 사기" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await getUser())) redirect(await backTo("/domains/new", await searchParams));
  const p = domainPrices();
  return <Shell><Suspense><Buy prices={["com", "kr", "co.kr", "net", "shop", "xyz", "io", "dev"].filter((x) => p[x]).map((x) => [x, p[x]!] as [string, number])} /></Suspense></Shell>;
}
