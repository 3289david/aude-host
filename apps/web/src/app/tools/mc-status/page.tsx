import { Shell } from "@/components/Shell";
import { MoreTools } from "../ToolShell";
import { McStatusTool } from "./McStatusTool";

export const metadata = {
  title: "마크 서버 상태 확인",
  description: "마인크래프트 서버 주소를 넣으면 켜져 있는지, 접속자 수, 버전, MOTD, 아이콘을 바로 보여 줘요. 무료, 가입 없이.",
  openGraph: { title: "마크 서버 상태 확인 | Audest Hosting", description: "주소만 넣으면 접속자 · 버전 · MOTD 까지", images: [{ url: "/og/showcase.png", width: 1200, height: 630 }] },
};

export default function Page() {
  return <Shell hero={{ title: "마크 서버 상태 확인", accent: "서버가 켜져 있는지 바로 확인해요" }}><McStatusTool /><MoreTools current="/tools/mc-status" /></Shell>;
}
