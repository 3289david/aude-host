import { Shell } from "@/components/Shell";
import { MoreTools } from "../ToolShell";
import { DnsTool } from "./DnsTool";

export const metadata = {
  title: "도메인 · 포트 확인",
  description: "도메인의 A · CNAME · MX · TXT · 마크 SRV 레코드를 보고, 서버 포트가 바깥에서 열려 있는지 확인해요. 무료.",
};

export default function Page() {
  return <Shell hero={{ title: "도메인 · 포트 확인", accent: "주소가 제대로 연결됐는지 확인해요" }}><DnsTool /><MoreTools current="/tools/dns" /></Shell>;
}
