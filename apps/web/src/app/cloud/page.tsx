import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { Home } from "./Home";

export const metadata = { title: "클라우드" };
export default async function Page() {
  if (!(await getUser())) redirect(await backTo("/cloud"));
  return <Shell><Home /></Shell>;
}
