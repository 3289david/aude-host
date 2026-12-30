import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { domainUrl } from "@aude/core/env";
import { siteId } from "@/lib/where";
import { Panel } from "./Panel";

export const metadata = { title: "서버 관리" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUser())) redirect(await backTo(`/servers/${id}`));
  return <Shell wide><Panel id={id} buyDomain={domainUrl("/domains/new")} back={(await siteId()) === "business" ? { href: "/workspaces", label: "워크스페이스" } : { href: "/servers", label: "내 서버" }} /></Shell>;
}
