import { Shell } from "@/components/Shell";
import { ResetForm } from "./ResetForm";

export const metadata = { title: "비밀번호 재설정" };
export default function Page() {
  return <Shell plain hero={{ title: "비밀번호 재설정", accent: "새 비밀번호를 정해 주세요" }}><ResetForm /></Shell>;
}
