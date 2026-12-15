import { Suspense } from "react";
import { redirect } from "next/navigation";
import { backTo } from "@/lib/backTo";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { DomainList } from "./DomainList";

export const metadata = { title: "도메인" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await getUser())) redirect(await backTo("/domains", await searchParams));
  return <Shell><Suspense><DomainList /></Suspense></Shell>;
}
