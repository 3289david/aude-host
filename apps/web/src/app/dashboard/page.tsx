import { redirect } from "next/navigation";
import { getUser } from "@/lib/session";
import { workspaces } from "@/lib/ws";

/** 예전 대시보드 주소: 지금 워크스페이스의 홈(AI 채팅)으로 */
export default async function Page() {
  const u = await getUser();
  if (!u) redirect("/login?next=/dashboard");
  const { now } = await workspaces(u.id);
  redirect(`/workspaces/${now.id}`);
}
