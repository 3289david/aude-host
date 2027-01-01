import { launchState, OPEN_MAX_KRW } from "@aude/core/launch";
import { Shell } from "@/components/Shell";
import { MoreTools } from "../ToolShell";
import { Calculator } from "./Calculator";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "서버 사양 계산기",
  description: "마크 서버 인원 · 플러그인 · 모드팩, 디스코드 봇 개수로 램이 얼마나 필요한지 계산하고 한 달 요금까지 보여 줘요.",
};

export default async function Page() {
  const { open, gift } = await launchState(), early = !open;
  return <Shell hero={{ title: "서버 사양 계산기", accent: "램이 얼마나 필요한지 계산해 드려요" }}><Calculator early={early} freeMonthKrw={gift ? OPEN_MAX_KRW : 0} /><MoreTools current="/tools/calculator" /></Shell>;
}
