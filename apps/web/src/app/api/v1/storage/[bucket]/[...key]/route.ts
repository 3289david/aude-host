import { putObject, deleteObject } from "@aude/core/cloud";
import { route } from "@/lib/http";
import { keyUser, run, sendFile } from "@/lib/cloudHttp";

type P = { bucket: string; key: string[] };
export const GET = route<P>(async (req, { bucket, key }) => sendFile(await keyUser(req, "storage"), bucket, key.join("/")));
export const PUT = route<P>(async (req, { bucket, key }) => { const u = await keyUser(req, "storage"); return run(() => putObject(u, bucket, key.join("/"), req.headers.get("content-type") ?? "", req.body)); });
export const DELETE = route<P>(async (req, { bucket, key }) => { const u = await keyUser(req, "storage"); await run(() => deleteObject(u, bucket, key.join("/"))); return { ok: true }; });
