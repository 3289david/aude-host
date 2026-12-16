import { redirect } from "next/navigation";
import { Suspense } from "react";
import { appUrl, businessDashUrl } from "@aude/core/env";
import { myWorkspaces } from "@aude/core/workspaces";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { siteId } from "@/lib/where";
import { WorkspaceView } from "./WorkspaceView";

export const metadata = { title: "워크스페이스" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await getUser();
  if (!u) redirect(await backTo(`/workspaces/${id}`));
  // 계약한 회사는 기업 화면에서, 보통 팀은 dash 에서 연다
  const ws = process.env.BUSINESS_DASH_URL ? (await myWorkspaces(u.id)).find((w) => w.id === id) : undefined, biz = (await siteId()) === "business";
  if (ws && (ws.plan === "ENTERPRISE") !== biz) redirect((biz ? appUrl : businessDashUrl)(`/workspaces/${id}`));
  return <Shell><Suspense><WorkspaceView id={id} /></Suspense></Shell>;
}
