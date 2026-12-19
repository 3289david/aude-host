import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getUser } from "@/lib/session";
import { docsUrl } from "@aude/core/env";
import { PhoneHome } from "./PhoneHome";

export const metadata = { title: "문자 관리" };
export default async function Page() {
  if (!(await getUser())) redirect("/login?next=/phone");
  return <Shell><PhoneHome guide={docsUrl("/sms-manage")} /></Shell>;
}
