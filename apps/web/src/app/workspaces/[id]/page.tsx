import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { WorkspaceView } from "./WorkspaceView";

export const metadata = { title: "워크스페이스" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUser())) redirect(await backTo(`/workspaces/${id}`));
  return <Shell><Suspense><WorkspaceView id={id} /></Suspense></Shell>;
}
