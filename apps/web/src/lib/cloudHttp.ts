import "server-only";
import type { NextRequest } from "next/server";
import { getObject, userOfKey, type Scope } from "@aude/core/cloud";
import { HttpError, bad, rateLimit } from "./http";
import { clientIp } from "./session";

/** 공개 API: Authorization: Bearer adk_… 액세스 키 확인 */
export async function keyUser(req: NextRequest, scope: Scope): Promise<string> {
  const ip = await clientIp(), r = await userOfKey(/^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim() ?? "", scope, ip);
  if (!r) { await rateLimit(`cloud-bad:${ip}`, 60, 600); throw new HttpError(401, "액세스 키가 맞지 않아요."); }
  if ("error" in r) throw new HttpError(403, r.error);
  await rateLimit(`cloud:${r.userId}`, 1200, 60);
  return r.userId;
}
export const run = async <T,>(fn: () => Promise<T>): Promise<T> => {
  try { return await fn(); } catch (e) { if (e instanceof HttpError) throw e; const m = e instanceof Error ? e.message : "실패했어요."; throw m === "찾을 수 없어요." ? new HttpError(404, m) : bad(m); }
};
// 우리 도메인에서 열려도 안전한 것만 바로 보여 준다. HTML · SVG 같은 것은 내려받게 한다 (로그인 쿠키를 노리는 페이지를 막는다)
const INLINE = /^(image\/(png|jpeg|gif|webp|avif|x-icon)|video\/(mp4|webm)|audio\/(mpeg|ogg|wav|mp4|webm)|text\/plain|application\/pdf)$/;
export async function sendFile(userId: string | null, bucket: string, key: string, download = false): Promise<Response> {
  const o = await run(() => getObject(userId, bucket, key)), inline = INLINE.test(o.type) && !download, file = encodeURIComponent(o.key.split("/").pop()!).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(o.stream(), { headers: {
    "content-type": inline ? (o.type === "text/plain" ? "text/plain; charset=utf-8" : o.type) : "application/octet-stream", "content-length": String(o.size), etag: `"${o.id}"`,
    "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${file}`, "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox", "x-content-type-options": "nosniff",
    "cache-control": userId ? "private, no-store" : "public, max-age=300", ...(userId ? {} : { "access-control-allow-origin": "*" }),
  } });
}
