import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { Verify } from "./Verify";

export const metadata = { title: "도메인 소유 확인" };
export default async function Page({ params }: { params: Promise<{ claim: string }> }) { const { claim } = await params; if (!(await getUser())) redirect(await backTo(`/domains/connect/${claim}`)); return <Shell><Verify id={claim} /></Shell>; }
