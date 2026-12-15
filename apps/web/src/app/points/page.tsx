import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { Points } from "./Points";

export const metadata = { title: "포인트 관리" };
export default async function Page() {
  if (!(await getUser())) redirect(await backTo("/points"));
  return <Shell><Suspense><Points /></Suspense></Shell>;
}
