import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Domains } from "./Domains";

export const metadata = { title: "서버 주소" };
export default async function Page() {
  const u = await getUser();
  if (!u) redirect("/login?next=/sites");
  return <Shell bare><Domains /></Shell>;
}
