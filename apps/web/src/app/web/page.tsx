import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { WebSites } from "./WebSites";

export const metadata = { title: "무료 웹사이트" };
export default async function Page() {
  if (!(await getUser())) redirect(await backTo("/web"));
  return <Shell><WebSites /></Shell>;
}
