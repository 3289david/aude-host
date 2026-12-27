import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { backTo } from "@/lib/backTo";
import { getUser } from "@/lib/session";
import { SetupWizard } from "./SetupWizard";

export const metadata = { title: "서버 설치" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUser())) redirect(await backTo(`/servers/${id}/setup`));
  return <Shell wide><SetupWizard id={id} /></Shell>;
}
