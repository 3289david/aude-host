import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { Keys } from "./Keys";

export const metadata = { title: "액세스 키" };
export default async function Page() { if (!(await getUser())) redirect(await backTo("/storage/keys")); return <Shell><Keys /></Shell>; }
