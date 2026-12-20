import { z } from "zod";
import { connectBucket, disconnectBucket, listBucketSites, updateBucketSite } from "@aude/core/edge";
import { listBuckets } from "@aude/core/s3/store";
import { listZones } from "@aude/core/zones";
import { route, requireUser, requireVerifiedUser, body, rateLimit } from "@/lib/http";
import { run } from "@/lib/run";
import { storageSpace } from "@/lib/ws";

/** 내 도메인으로 연 저장소 사이트 */
export const GET = route(async () => {
  const u = await requireUser(), { space: sp } = await storageSpace(u.id);
  return { sites: await listBucketSites(sp), zones: (await listZones(u)).filter((z) => z.status === "ACTIVE").map((z) => ({ id: z.id, name: z.name })), buckets: (await listBuckets(sp)).map((b) => b.name) };
});
export const POST = route(async (req) => {
  const u = await requireVerifiedUser(); await rateLimit(`bucket-site:${u.id}`, 30, 600);
  const b = await body(req, z.object({ zoneId: z.string().max(60), name: z.string().max(253), bucket: z.string().max(63), prefix: z.string().max(300).optional(), spa: z.boolean() }));
  const { space: sp } = await storageSpace(u.id, "write"); return run(() => connectBucket(u, sp, b));
});
export const PATCH = route(async (req) => { const u = await requireUser(), b = await body(req, z.object({ id: z.string().max(60), spa: z.boolean().optional(), prefix: z.string().max(300).optional() })); const { space: sp } = await storageSpace(u.id, "write"); await run(() => updateBucketSite(sp, b.id, b)); return { ok: true }; });
export const DELETE = route(async (req) => { const u = await requireUser(), b = await body(req, z.object({ id: z.string().max(60) })); const { space: sp } = await storageSpace(u.id, "write"); await run(() => disconnectBucket(sp, b.id)); return { ok: true }; });
