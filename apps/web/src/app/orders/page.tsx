import { redirect } from "next/navigation";

/** 주문 목록은 계정 › 결제에 있다 */
export default function Page() {
  redirect("/account?tab=pay");
}
