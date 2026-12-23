import { redirect } from "next/navigation";
import { domainUrl } from "@aude/core/env";

/** 예전 주소: 웹호스팅은 도메인 화면으로 옮겼다 */
export default function Page() { redirect(domainUrl("/domains/web")); }
