import { Shell } from "@/components/Shell";
import { ResetForm } from "./ResetForm";

export const metadata = { title: "비밀번호 재설정" };
export default function Page() {
  return <Shell hero={{ title: "비밀번호 재설정" }}><ResetForm /></Shell>;
}
