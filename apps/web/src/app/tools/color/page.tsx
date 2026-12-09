import { Shell } from "@/components/Shell";
import { MoreTools } from "../ToolShell";
import { ColorTool } from "./ColorTool";

export const metadata = {
  title: "마크 색깔 글자 만들기",
  description: "마인크래프트 & 색 코드, 굵게 · 기울임, 그라데이션(HEX) 글자를 미리 보면서 만들고 복사해요. MOTD · 채팅 · 표지판 · 플러그인 설정용.",
};

export default function Page() {
  return <Shell hero={{ title: "마크 색깔 글자 만들기", accent: "색 코드를 미리 보면서 만들 수 있어요" }}><ColorTool /><MoreTools current="/tools/color" /></Shell>;
}
