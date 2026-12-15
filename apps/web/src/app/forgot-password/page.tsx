import { Shell } from "@/components/Shell";
import { ForgotForm } from "./ForgotForm";

export const metadata = { title: "비밀번호 찾기" };
export default function Page() {
  return <Shell plain hero={{ title: "비밀번호 찾기", accent: "메일로 재설정 링크를 보내 드려요" }}><ForgotForm /></Shell>;
}
