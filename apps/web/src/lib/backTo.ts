import "server-only";
import { accountsUrl, domainUrl, businessUrl } from "@aude/core/env";

/** 로그인 화면 주소. 로그인하면 지금 보던 서비스의 같은 화면(검색어까지)으로 돌아온다 */
export function backTo(path: string, search: Record<string, string | string[] | undefined> = {}): string {
  const q = new URLSearchParams(Object.entries(search).filter((e): e is [string, string] => typeof e[1] === "string")).toString();
  const own = /^\/domains(\/|$)/.test(path) ? domainUrl : /^\/workspaces(\/|$)/.test(path) ? businessUrl : /^\/(account|oauth|qr)(\/|$)/.test(path) ? accountsUrl : null;
  const full = `${path}${q ? `?${q}` : ""}`;
  return accountsUrl(`/login?next=${encodeURIComponent(own ? own(full) : full)}`);
}
