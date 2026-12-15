import { readLogout } from "@aude/core/identity";
import { getUser } from "@/lib/session";
import { Plain } from "../Plain";
import { ConfirmLogout } from "./ConfirmLogout";

export const metadata = { title: "로그아웃", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const r = await readLogout(await searchParams, (await getUser())?.id ?? null);
  return <Plain title="로그아웃할까요?"><p className="text-sm text-muted">{r.appName ? `${r.appName}에서 로그아웃을 요청했어요. ` : ""}Audest와 Audest로 로그인한 서비스에서 모두 로그아웃돼요.</p><ConfirmLogout to={r.to ?? "/login"} /></Plain>;
}
