import { Shell } from "@/components/Shell";
import { TicketView } from "@/components/TicketView";

export const metadata = { title: "문의" };
export default async function Page({ params }: { params: Promise<{ tid: string }> }) {
  const { tid } = await params;
  return <Shell><TicketView id={tid} /></Shell>;
}
