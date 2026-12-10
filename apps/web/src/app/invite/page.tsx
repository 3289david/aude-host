import { redirect } from "next/navigation";

// 예전 주소: 이벤트 페이지는 /event 로 옮겼다 (/invite/<토큰> 은 서버 팀 초대라 그대로)
export default function Page() {
  redirect("/event");
}
