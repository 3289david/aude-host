import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { FreeTools } from "./FreeTools";

export const metadata = { title: "무료 도구" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/tools");
  return <Shell><Suspense><FreeTools /></Suspense></Shell>;
}
