import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { docsUrl, apiUrl, accountsUrl } from "@aude/core/env";
import { PhoneHome } from "./PhoneHome";

export const metadata = { title: "원격 관리" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/phone");
  return <Shell><PhoneHome guide={docsUrl("/sms-manage")} mcpUrl={apiUrl("/mcp")} tokensUrl={accountsUrl("/account#tokens")} /></Shell>;
}
