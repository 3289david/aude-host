import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { InviteFriends } from "./InviteFriends";

export const metadata = { title: "친구 초대" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/invite");
  return <Shell><InviteFriends /></Shell>;
}
