import { kvList } from "@aude/core/cloud";
import { route } from "@/lib/http";
import { keyUser, run } from "@/lib/cloudHttp";

export const GET = route<{ table: string }>(async (req, { table }) => { const u = await keyUser(req, "data"), q = req.nextUrl.searchParams; return run(() => kvList(u, table, { prefix: q.get("prefix") ?? undefined, after: q.get("after") ?? undefined, limit: Number(q.get("limit")) || undefined })); });
