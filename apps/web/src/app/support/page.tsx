import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { SupportCenter } from "./SupportCenter";

export const metadata = { title: "고객지원" };
export default async function Page() {
  const u = await getUser().catch(() => null);
  return <Shell><SupportCenter loggedIn={!!u} /></Shell>;
}
