import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { LinkPanel } from "./LinkPanel";

export const metadata = { title: "Aude Link" };
export default async function Page({ params }: { params: Promise<{ tid: string }> }) {
  const { tid } = await params;
  const u = await getUser();
  if (!u) redirect(`/login?next=/tunnels/${tid}`);
  return <Shell><LinkPanel id={tid} /></Shell>;
}
