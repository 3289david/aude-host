import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { ShieldOverview } from "./ShieldOverview";

export const metadata = { title: "Aude Shield" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/shield");
  return <Shell wide hero={{ title: "Aude Shield", accent: "모든 서비스를 한 번에 지켜요." }}><ShieldOverview /></Shell>;
}
