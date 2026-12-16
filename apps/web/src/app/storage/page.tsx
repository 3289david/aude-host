import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { Buckets } from "./Buckets";

export const metadata = { title: "S3 Storage" };
export default async function Page() { if (!(await getUser())) redirect(await backTo("/storage")); return <Shell><Buckets /></Shell>; }
