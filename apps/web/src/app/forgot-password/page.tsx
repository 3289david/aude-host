import { Shell } from "@/components/Shell";
import { ForgotForm } from "./ForgotForm";

export const metadata = { title: "비밀번호 찾기" };
export default function Page() {
  return <Shell hero={{ title: "비밀번호 찾기" }}><ForgotForm /></Shell>;
}
