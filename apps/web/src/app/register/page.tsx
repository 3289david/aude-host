import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { AuthForm } from "@/components/AuthForm";

export const metadata = { title: "회원가입" };
export default function Page() {
  return <Shell><AuthForm mode="register" /></Shell>;
}
