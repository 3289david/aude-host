import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Account } from "./Account";
import { backTo } from "@/lib/backTo";

export const metadata = { title: "계정" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await getUser())) redirect(await backTo("/account", await searchParams));
  return <Shell><Suspense><Account portoneCode={process.env.NEXT_PUBLIC_PORTONE_IMP_CODE ?? null} /></Suspense></Shell>;
}
