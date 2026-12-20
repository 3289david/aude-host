import { NextResponse, type NextRequest } from "next/server";
import { scimAuth, ScimError, type ScimCtx } from "@aude/core/scim";
import { rateLimit, HttpError } from "@/lib/http";
import { clientIp } from "@/lib/session";

const TYPE = "application/scim+json";
export const scimJson = (data: unknown, status = 200) => status === 204 ? new NextResponse(null, { status }) : NextResponse.json(data, { status, headers: { "content-type": TYPE } });

/** SCIM 요청: 토큰 확인 · 요청 수 제한 · SCIM 형식의 오류 */
export function scim<P = Record<string, never>>(fn: (req: NextRequest, ctx: ScimCtx, params: P) => Promise<NextResponse>) {
  return async (req: NextRequest, { params }: { params: Promise<P> }) => {
    try {
      await rateLimit(`scim:${await clientIp()}`, 600, 60).catch((e) => { if (e instanceof HttpError) throw new ScimError(429, "요청이 너무 많아요. 잠시 뒤 다시 보내 주세요."); throw e; });
      const ctx = await scimAuth(req.headers.get("authorization"));
      return await fn(req, ctx, await params);
    } catch (e) {
      if (e instanceof ScimError) return scimJson(e.body(), e.status);
      console.error("[scim]", e);
      return scimJson(new ScimError(500, "서버 오류가 났어요.").body(), 500);
    }
  };
}

export async function scimBody<T>(req: NextRequest): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new ScimError(400, "본문이 JSON 이 아니에요.", "invalidSyntax"); }
}
