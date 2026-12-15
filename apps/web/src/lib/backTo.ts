import "server-only";
import { accountsUrl } from "@aude/core/env";
import { SITES, siteId } from "./where";

/** 로그인 화면 주소. 로그인하면 지금 보던 서비스의 같은 화면(검색어까지)으로 돌아온다 */
export async function backTo(path: string, search: Record<string, string | string[] | undefined> = {}): Promise<string> {
  const q = new URLSearchParams(Object.entries(search).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  return accountsUrl(`/login?next=${encodeURIComponent(SITES[await siteId()].url(`${path}${q ? `?${q}` : ""}`))}`);
}
