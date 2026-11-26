import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { OrderFlow } from "./OrderFlow";

export const metadata = { title: "서버 주문" };
export default function Page() {
  return <Shell hero={{ title: "사양 고르고,", accent: "바로 시작." }}><Suspense><OrderFlow /></Suspense></Shell>;
}
