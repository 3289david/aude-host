import { jwks } from "@aude/core/identity";
import { NextResponse } from "next/server";
import { CORS, preflight } from "@/lib/oidc";

export const dynamic = "force-dynamic";
/** ID 토큰 서명을 확인하는 공개 키 */
export const GET = async () => NextResponse.json(await jwks(), { headers: { ...CORS, "cache-control": "public, max-age=600" } });
export const OPTIONS = preflight;
