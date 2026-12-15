import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { DomainView } from "./DomainView";

export const metadata = { title: "도메인 관리" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUser())) redirect(backTo(`/domains/${id}`));
  return <Shell><Suspense><DomainView id={id} /></Suspense></Shell>;
}
