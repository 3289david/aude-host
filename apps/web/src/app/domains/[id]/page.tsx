import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { domainNav } from "@/lib/domainNav";
import { getUser } from "@/lib/session";
import { siteId } from "@/lib/where";
import { DomainView } from "./DomainView";

export const metadata = { title: "도메인 관리" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUser())) redirect(await backTo(`/domains/${id}`));
  const biz = (await siteId()) === "business", home = biz ? "/workspaces" : "/domains";
  return <Shell nav={domainNav(id, home, biz ? "워크스페이스" : "내 도메인")}><Suspense><DomainView id={id} home={home} /></Suspense></Shell>;
}
