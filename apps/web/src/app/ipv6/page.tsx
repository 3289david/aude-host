import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Ipv6Home } from "./Ipv6Home";
import { docsUrl } from "@aude/core/env";

export const metadata = { title: "IPv6" };
export default async function Page() {
  const u = await getUser();
  if (!u) redirect("/login?next=/ipv6");
  return <Shell bare><Ipv6Home links={{ anywhere: docsUrl("/ipv6-anywhere"), api: docsUrl("/api") }} /></Shell>;
}
