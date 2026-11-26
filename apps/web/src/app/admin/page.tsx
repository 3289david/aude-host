import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Admin } from "./Admin";

export const metadata = { title: "관리자" };
export default async function Page() {
  const u = await getUser();
  if (!u || u.role !== "ADMIN") redirect("/");
  return <Shell wide><Admin /></Shell>;
}
