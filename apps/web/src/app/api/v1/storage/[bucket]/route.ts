import { listObjects } from "@aude/core/cloud";
import { route } from "@/lib/http";
import { keyUser, run } from "@/lib/cloudHttp";

export const GET = route<{ bucket: string }>(async (req, { bucket }) => { const u = await keyUser(req, "storage"), q = req.nextUrl.searchParams; return run(() => listObjects(u, bucket, { prefix: q.get("prefix") ?? undefined, after: q.get("after") ?? undefined, limit: Number(q.get("limit")) || undefined })); });
