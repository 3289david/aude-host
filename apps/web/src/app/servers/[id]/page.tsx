import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { Panel } from "./Panel";

export const metadata = { title: "서버 관리" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUser())) redirect(`/login?next=/servers/${id}`);
  return <Shell wide><Panel id={id} /></Shell>;
}
