import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Tunnels } from "./Tunnels";

export const metadata = { title: "Aude Link" };
export default async function Page() {
  const u = await getUser();
  if (!u) redirect("/login?next=/tunnels");
  return <Shell bare><Tunnels /></Shell>;
}
