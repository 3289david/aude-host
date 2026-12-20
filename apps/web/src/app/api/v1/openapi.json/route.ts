import { apiUrl } from "@aude/core/env";
import { openApi } from "@/lib/apiSpec";

/** OpenAPI 3.1 명세 (토큰 없이 누구나) */
export function GET() {
  return Response.json(openApi(apiUrl()), { headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
}
