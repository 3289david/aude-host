import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { Mailbox } from "./Mailbox";

export const metadata = { title: "메일" };
export default async function Page() {
  if (!(await getUser())) redirect(await backTo("/domains/mail"));
  return <Shell><Mailbox /></Shell>;
}
