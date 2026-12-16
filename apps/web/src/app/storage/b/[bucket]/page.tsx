import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { Files } from "./Files";

export async function generateMetadata({ params }: { params: Promise<{ bucket: string }> }) { return { title: (await params).bucket }; }
export default async function Page({ params }: { params: Promise<{ bucket: string }> }) { const { bucket } = await params; if (!(await getUser())) redirect(await backTo(`/storage/b/${bucket}`)); return <Shell><Files bucket={bucket} /></Shell>; }
