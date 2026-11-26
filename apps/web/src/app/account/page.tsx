import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Account } from "./Account";

export const metadata = { title: "계정" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/account");
  return <Shell hero={{ title: "계정", accent: "내 정보와 보안." }}><Suspense><Account portoneCode={process.env.NEXT_PUBLIC_PORTONE_IMP_CODE ?? null} /></Suspense></Shell>;
}
