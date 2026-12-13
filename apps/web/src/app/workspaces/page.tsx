import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { WorkspaceList } from "./WorkspaceList";

export const metadata = { title: "워크스페이스" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/workspaces");
  return <Shell hero={{ title: "워크스페이스", accent: "팀과 함께 서버를 관리해요" }}><WorkspaceList /></Shell>;
}
