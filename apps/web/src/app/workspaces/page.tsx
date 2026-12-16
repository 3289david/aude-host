import { redirect } from "next/navigation";
import { appUrl } from "@aude/core/env";
import { myWorkspaces } from "@aude/core/workspaces";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { siteId } from "@/lib/where";
import { WorkspaceList } from "./WorkspaceList";

export const metadata = { title: "워크스페이스" };
export default async function Page() {
  const u = await getUser();
  if (!u) redirect(await backTo("/workspaces"));
  if ((await siteId()) === "business") {
    // 기업 화면은 계약한 회사의 멤버만 쓴다. 회사가 하나면 바로 그 회사로
    const mine = (await myWorkspaces(u.id)).filter((w) => w.plan === "ENTERPRISE");
    if (!mine.length) redirect(appUrl("/workspaces"));
    if (mine.length === 1) redirect(`/workspaces/${mine[0]!.id}`);
    return <Shell><WorkspaceList company /></Shell>;
  }
  return <Shell><WorkspaceList company={process.env.BUSINESS_DASH_URL ? false : undefined} /></Shell>;
}
