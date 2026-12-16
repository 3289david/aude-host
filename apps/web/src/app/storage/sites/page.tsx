import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { backTo } from "@/lib/backTo";
import { Sites } from "./Sites";

export const metadata = { title: "사이트" };
export default async function Page() { if (!(await getUser())) redirect(await backTo("/storage/sites")); return <Shell><Sites /></Shell>; }
