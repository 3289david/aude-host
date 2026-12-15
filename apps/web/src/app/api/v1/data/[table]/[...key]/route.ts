import { z } from "zod";
import { kvGet, kvPut, kvDelete } from "@aude/core/cloud";
import { route, body } from "@/lib/http";
import { keyUser, run } from "@/lib/cloudHttp";

type P = { table: string; key: string[] };
export const GET = route<P>(async (req, { table, key }) => { const u = await keyUser(req, "data"); return run(() => kvGet(u, table, key.join("/"))); });
export const PUT = route<P>(async (req, { table, key }) => { const u = await keyUser(req, "data"); const b = await body(req, z.object({ value: z.unknown(), ttl: z.number().int().min(1).max(31_536_000).optional() })); await run(() => kvPut(u, table, key.join("/"), b.value, b.ttl)); return { ok: true }; });
export const DELETE = route<P>(async (req, { table, key }) => { const u = await keyUser(req, "data"); await run(() => kvDelete(u, table, key.join("/"))); return { ok: true }; });
