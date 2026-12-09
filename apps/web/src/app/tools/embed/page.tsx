import { Shell } from "@/components/Shell";
import { MoreTools } from "../ToolShell";
import { EmbedTool } from "./EmbedTool";

export const metadata = {
  title: "디스코드 임베드 만들기",
  description: "디스코드 공지용 임베드를 미리 보면서 만들고, 웹훅으로 바로 보내거나 JSON 으로 복사해요. 무료, 가입 없이.",
};

export default function Page() {
  return <Shell wide hero={{ title: "디스코드 임베드 만들기", accent: "미리 보면서 만들고 바로 보낼 수 있어요" }}><EmbedTool /><MoreTools current="/tools/embed" /></Shell>;
}
