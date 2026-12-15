import { putObject } from "@aude/core/cloud";
import { route, requireVerifiedUser, requireUser, rateLimit } from "@/lib/http";
import { run, sendFile } from "@/lib/cloudHttp";

/** 콘솔에서 파일 올리기 · 받기 */
export const PUT = route(async (req) => { const u = await requireVerifiedUser(), q = req.nextUrl.searchParams; await rateLimit(`cloud-up:${u.id}`, 600, 600); return run(() => putObject(u.id, q.get("bucket") ?? "", q.get("key") ?? "", req.headers.get("content-type") ?? "", req.body)); });
export const GET = route(async (req) => { const u = await requireUser(), q = req.nextUrl.searchParams; return sendFile(u.id, q.get("bucket") ?? "", q.get("key") ?? "", true); });
