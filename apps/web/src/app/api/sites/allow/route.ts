import { siteForHost } from "@aude/core/sites";
import { bucketSiteForHost } from "@aude/core/edge";
import { linkHost } from "@aude/core/domainApps";
import { route } from "@/lib/http";

// Caddy on_demand_tls ask: 등록·확인된 도메인에만 인증서를 발급한다
export const GET = route(async (req) => {
  const d = (req.nextUrl.searchParams.get("domain") ?? "").toLowerCase();
  return new Response(null, { status: d && ((await siteForHost(d)) || (await bucketSiteForHost(d)) || (await linkHost(d))) ? 200 : 404 });
});
