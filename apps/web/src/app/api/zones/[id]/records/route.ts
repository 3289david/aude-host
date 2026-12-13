import { z } from "zod";
import { listRecords, createRecord, updateRecord, deleteRecord } from "@aude/core/zones";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
const Rec = z.object({
  type: z.enum(["A", "AAAA", "CNAME", "TXT", "MX", "SRV", "CAA", "NS"]), name: z.string().max(253), content: z.string().max(2048),
  proxied: z.boolean().optional(), ttl: z.number().int().min(1).max(86400).optional(), priority: z.number().int().min(0).max(65535).optional(), comment: z.string().max(100).optional(),
});

export const GET = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); return wrap(() => listRecords(id, u)); });
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(); await rateLimit(`dns:${u.id}`, 120, 600);
  const b = await body(req, Rec); return wrap(() => createRecord(id, u, b));
});
export const PUT = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(); await rateLimit(`dns:${u.id}`, 120, 600);
  const b = await body(req, Rec.extend({ recordId: z.string() })); return wrap(() => updateRecord(id, u, b.recordId, b));
});
export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ recordId: z.string() })); await wrap(() => deleteRecord(id, u, b.recordId)); return { ok: true };
});
