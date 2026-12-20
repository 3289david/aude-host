import { samlMetadata } from "@aude/core/sso";

/** Audest(SP) SAML 메타데이터. Entity ID 도 이 주소다 */
export async function GET() {
  return new Response(samlMetadata(), { headers: { "content-type": "application/samlmetadata+xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
