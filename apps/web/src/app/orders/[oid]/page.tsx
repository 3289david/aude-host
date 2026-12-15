import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { OrderView } from "./OrderView";

export const metadata = { title: "주문 / 결제" };
export default async function Page({ params }: { params: Promise<{ oid: string }> }) {
  const { oid } = await params;
  // 메일의 '주문 보기' 링크로 로그인 없이 들어오면 로그인 뒤 이 주문으로
  if (!(await getUser())) redirect(await backTo(`/orders/${oid}`));
  return <Shell hero={{ title: "주문", accent: "결제하면 바로 만들어져요" }}><OrderView id={oid} /></Shell>;
}
