import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { TicketView } from "@/components/TicketView";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";

export const metadata = { title: "문의" };
export default async function Page({ params }: { params: Promise<{ tid: string }> }) {
  const { tid } = await params;
  if (!(await getUser())) redirect(await backTo(`/support/${tid}`));
  return <Shell><TicketView id={tid} /></Shell>;
}
