import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { WebSites } from "./WebSites";

export const metadata = { title: "웹호스팅" };
export default async function Page() {
  if (!(await getUser())) redirect(await backTo("/domains/web"));
  return <Shell><WebSites /></Shell>;
}
