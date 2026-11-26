import { redirect } from "next/navigation";

// 커뮤니티 프리셋 기능은 없앴습니다. 예전 링크는 대시보드로 보냅니다.
export default function Page() {
  redirect("/dashboard");
}
