import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Dashboard } from "./Dashboard";

export const metadata = { title: "대시보드" };
export default async function Page() {
  const u = await getUser();
  if (!u) redirect("/login?next=/dashboard");
  return (
    <Shell wide>
      <Dashboard name={u.name} />
    </Shell>
  );
}
