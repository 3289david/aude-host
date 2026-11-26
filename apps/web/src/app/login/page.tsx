import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "로그인" };
export default function Page() {
  return <Shell><AuthForm mode="login" /></Shell>;
}
