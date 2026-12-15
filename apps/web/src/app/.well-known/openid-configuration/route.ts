import { discovery } from "@aude/core/identity";
import { NextResponse } from "next/server";
import { CORS, preflight } from "@/lib/oidc";

export const dynamic = "force-dynamic";
/** OpenID Connect 자동 설정 */
export const GET = () => NextResponse.json(discovery(), { headers: { ...CORS, "cache-control": "public, max-age=3600" } });
export const OPTIONS = preflight;
