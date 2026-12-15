import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { OAuthError, clientOf } from "@aude/core/identity";
import { HttpError, rateLimit } from "./http";
import { clientIp } from "./session";

/** 브라우저 앱도 부를 수 있게. 쿠키는 쓰지 않으니 어디서 불러도 안전하다 */
export const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-max-age": "86400" };
export const preflight = () => new NextResponse(null, { status: 204, headers: CORS });
export const oidcJson = (data: unknown, status = 200, extra: Record<string, string> = {}) => NextResponse.json(data, { status, headers: { ...CORS, "cache-control": "no-store", pragma: "no-cache", ...extra } });

/** OAuth 표준 오류 모양으로 답한다 (개발자가 쓰는 라이브러리가 읽는다) */
export function oidc(fn: (req: NextRequest) => Promise<Response>) {
  return async (req: NextRequest) => {
    try { return await fn(req); } catch (e) {
      if (e instanceof OAuthError) return oidcJson({ error: e.code, error_description: e.message }, e.status, e.status === 401 ? { "www-authenticate": `${e.code === "invalid_token" ? "Bearer" : "Basic"} error="${e.code}"` } : {});
      if (e instanceof HttpError && e.status === 429) return oidcJson({ error: "temporarily_unavailable", error_description: "too many requests" }, 429, { "retry-after": "60" });
      console.error("[oidc]", req.nextUrl.pathname, e);
      return oidcJson({ error: "server_error" }, 500);
    }
  };
}
/** 폼과 앱 인증 (client_secret_basic · client_secret_post · 공개 앱) */
export async function readClient(req: NextRequest) {
  const form = await req.formData().catch(() => { throw new OAuthError("invalid_request", "form body is required"); });
  const get = (k: string) => { const v = form.get(k); return typeof v === "string" && v ? v : null; };
  let id = get("client_id"), secret = get("client_secret");
  const basic = /^Basic (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (basic) {
    const raw = Buffer.from(basic, "base64").toString(), i = raw.indexOf(":");
    const dec = (x: string) => { try { return decodeURIComponent(x.replace(/\+/g, " ")); } catch { return x; } };
    id = dec(raw.slice(0, i)); secret = dec(raw.slice(i + 1));
  }
  await rateLimit(`oidc:${(id ?? "").slice(0, 60)}:${await clientIp()}`, 300, 60);
  return { app: await clientOf(id ?? "", secret), get };
}
