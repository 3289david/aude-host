import { nextUrl } from "@/lib/hosts";
import { Plain } from "../../oauth/Plain";
import { MagicLogin } from "./MagicLogin";

export const metadata = { title: "메일 링크로 로그인", robots: { index: false }, referrer: "no-referrer" as const };
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; next?: string }> }) {
  const { token = "", next } = await searchParams;
  return <Plain title="Audest에 로그인해요"><MagicLogin token={token} next={nextUrl(next)} /></Plain>;
}
