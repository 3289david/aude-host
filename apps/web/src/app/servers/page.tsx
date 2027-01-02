import { freeMonth, launchState } from "@aude/core/launch";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { NoticeLine } from "@/components/NoticeLine";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { ServersView } from "./ServersView";
import { backTo } from "@/lib/backTo";

export const metadata = { title: "내 서버" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await getUser();
  // ?renew= (메일의 연장 링크) · ?new= 를 로그인 뒤에도 그대로
  if (!u) redirect(await backTo("/servers", await searchParams));
  // 큰 제목 없이 바로 서버 목록 (작은 제목은 목록 위에)
  return <Shell wide><NoticeLine /><Suspense><ServersView early={u.role !== "ADMIN" && !(await launchState()).open} gift={!!(await freeMonth(u.id))} /></Suspense></Shell>;
}
