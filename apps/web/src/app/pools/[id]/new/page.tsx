import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { NewServer } from "./NewServer";

export const metadata = { title: "서버 만들기" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await getUser())) redirect(`/login?next=/pools/${id}/new`);
  return <Shell hero={{ title: "서버 만들기", accent: "몇 초면 만들어져요" }}><Suspense><NewServer poolId={id} /></Suspense></Shell>;
}
