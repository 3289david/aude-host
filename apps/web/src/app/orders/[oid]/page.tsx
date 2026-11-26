import { Shell } from "@/components/Shell";
import { OrderView } from "./OrderView";

export const metadata = { title: "주문 / 결제" };
export default async function Page({ params }: { params: Promise<{ oid: string }> }) {
  const { oid } = await params;
  return <Shell hero={{ title: "주문", accent: "결제만 하면 끝." }}><OrderView id={oid} /></Shell>;
}
