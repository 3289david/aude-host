import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { JoinWorkspace } from "./JoinWorkspace";

export const metadata = { title: "워크스페이스 초대" };
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  if (!(await getUser())) redirect(await backTo("/workspaces/join", { token }));
  return <Shell><JoinWorkspace token={token} /></Shell>;
}
