import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Events } from "./Events";

export const metadata = { title: "이벤트" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/invite");
  return <Shell><Events /></Shell>;
}
