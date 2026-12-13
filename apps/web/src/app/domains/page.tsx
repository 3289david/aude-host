import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { DomainList } from "./DomainList";

export const metadata = { title: "도메인" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/domains");
  return <Shell hero={{ title: "도메인", accent: "사고, 연결하고, 지켜요" }}><DomainList /></Shell>;
}
