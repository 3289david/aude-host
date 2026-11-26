import { Shell } from "@/components/Shell";
import { ResetForm } from "./ResetForm";

export default function Page() {
  return <Shell hero={{ title: "비밀번호 재설정", accent: "새 비밀번호로." }}><ResetForm /></Shell>;
}
