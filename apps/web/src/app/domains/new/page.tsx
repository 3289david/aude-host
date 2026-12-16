import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { priceTable } from "@aude/core/registrar";
import { Buy } from "./Buy";

export const metadata = { title: "도메인 사기" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await getUser())) redirect(await backTo("/domains/new", await searchParams));
  const all = await priceTable();
  return <Shell><Suspense><Buy prices={["com", "net", "org", "xyz", "shop", "dev", "app", "io"].flatMap((x) => all.filter((r) => r.tld === x)).map((r) => [r.tld, r.price.first, r.price.next] as [string, number, number])} /></Suspense></Shell>;
}
