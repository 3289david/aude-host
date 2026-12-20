import { z } from "zod";
import * as S from "@aude/core/s3/store";
import { storageBill } from "@aude/core/s3/billing";
import { s3Url } from "@aude/core/env";
import { route, requireUser, requireVerifiedUser, body, rateLimit } from "@/lib/http";
import { run } from "@/lib/run";
import { storageSpace } from "@/lib/ws";

/** 콘솔이 읽는 것: 저장소 목록 · 키 · 파일 목록 */
export const GET = route(async (req) => {
  const u = (await requireUser()).id, q = (k: string) => req.nextUrl.searchParams.get(k) || undefined, { space: sp, ws } = await storageSpace(u);
  return run(async () => {
    if (q("s") === "keys") return { keys: await S.listKeys(sp), buckets: (await S.listBuckets(sp)).map((b) => b.name), endpoint: s3Url() };
    if (q("s") === "info") {
      const b = await S.bucketBy(q("bucket") ?? "", sp), n = (await S.listBuckets(sp)).find((x) => x.id === b.id)!;
      return { name: b.name, public: b.public, cors: b.cors, expireDays: b.expireDays, createdAt: b.createdAt, files: n.files, bytes: n.bytes, endpoint: s3Url() };
    }
    if (q("bucket")) {
      const b = await S.bucketBy(q("bucket")!, sp), l = await S.list(b, { prefix: q("prefix"), delimiter: q("all") ? undefined : "/", after: q("after") ? S.fromToken(q("after")!) : undefined, max: 200 });
      return { bucket: { name: b.name, public: b.public }, endpoint: s3Url(), folders: l.folders, files: l.files.map((o) => ({ key: o.key, size: o.size, type: o.type, etag: o.etag, createdAt: o.createdAt, ...(b.public ? { url: S.publicUrl(b.name, o.key) } : {}), ...(o.type.startsWith("image/") && o.type !== "image/svg+xml" && o.size < 5_000_000 ? { thumb: S.signUrl(sp, "GET", b.name, o.key, 3600) } : {}) })), next: l.truncated ? S.tokenOf(l.next) : null };
    }
    return { buckets: (await S.listBuckets(sp)).map((b) => ({ name: b.name, public: b.public, files: b.files, bytes: b.bytes, createdAt: b.createdAt })), used: await S.usedBytes(sp), bill: await storageBill(S.scopeOf(sp)), workspace: { name: ws.name, personal: ws.personal, role: ws.role }, endpoint: s3Url() };
  });
});
const s = (n: number) => z.string().min(1).max(n), keyed = { bucket: s(63), key: s(1024) };
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("bucket"), name: s(63), public: z.boolean() }), z.object({ do: z.literal("set"), bucket: s(63), public: z.boolean().optional(), expireDays: z.number().int().min(1).max(3650).nullable().optional(), origins: z.array(s(200)).max(20).optional() }), z.object({ do: z.literal("drop"), bucket: s(63) }),
  z.object({ do: z.literal("delete"), bucket: s(63), keys: z.array(s(1024)).max(1000), prefixes: z.array(s(1024)).max(100) }), z.object({ do: z.literal("folder"), ...keyed }), z.object({ do: z.literal("rename"), ...keyed, to: s(1024) }),
  z.object({ do: z.literal("put"), ...keyed }), z.object({ do: z.literal("link"), ...keyed, seconds: z.number().int().min(60).max(604_800), download: z.boolean().optional() }),
  z.object({ do: z.literal("start"), ...keyed, type: z.string().max(200) }), z.object({ do: z.literal("parts"), ...keyed, uploadId: s(60), from: z.number().int().min(1), to: z.number().int().max(10_000) }), z.object({ do: z.literal("finish"), ...keyed, uploadId: s(60) }), z.object({ do: z.literal("abort"), ...keyed, uploadId: s(60) }),
  z.object({ do: z.literal("key"), name: s(60), readOnly: z.boolean(), buckets: z.array(s(63)).max(20) }), z.object({ do: z.literal("dropKey"), id: s(60) }),
]);
export const POST = route(async (req) => {
  const u = (await requireVerifiedUser()).id; await rateLimit(`storage:${u}`, 3000, 600);
  const b = await body(req, Act), { space: sp } = await storageSpace(u, b.do === "drop" || b.do === "key" || b.do === "dropKey" ? "admin" : "write"), bucket = "bucket" in b ? await run(() => S.bucketBy(b.bucket, sp)) : null;
  const r = await run<unknown>(async () => { switch (b.do) {
    case "bucket": await S.createBucket(sp, b.name, b.public); return;
    case "set": return S.updateBucket(bucket!, { ...(b.public !== undefined ? { public: b.public } : {}), ...(b.expireDays !== undefined ? { expireDays: b.expireDays } : {}), ...(b.origins ? { cors: b.origins.length ? [{ origins: b.origins, methods: ["GET", "HEAD", "PUT", "POST", "DELETE"] }] : [] } : {}) });
    case "drop": return S.deleteBucket(bucket!, true);
    case "delete": await S.remove(bucket!, b.keys); for (const p of b.prefixes) if (p.endsWith("/")) await S.removePrefix(bucket!, p); return;
    case "folder": { const { Readable } = await import("node:stream"); await S.put(bucket!, b.key.replace(/\/*$/, "/"), Readable.from([]), { type: "application/x-directory", meta: {}, headers: {} }); return; }
    case "rename": { const o = await S.head(bucket!, b.key); if (b.to === b.key) return; if (await S.head(bucket!, b.to).catch(() => null)) throw new Error("같은 이름의 파일이 있어요."); await S.copy(o, bucket!, b.to, null); await S.remove(bucket!, [b.key]); return; }
    case "put": return { url: S.signUrl(sp, "PUT", b.bucket, S.checkKey(b.key), 3600) };
    case "link": { await S.head(bucket!, b.key); return { url: S.signUrl(sp, "GET", b.bucket, b.key, b.seconds, b.download ? { "response-content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(b.key.split("/").pop()!)}` } : {}) }; }
    case "start": return { uploadId: (await S.startUpload(bucket!, b.key, { type: b.type || "application/octet-stream", meta: {}, headers: {} })).id };
    case "parts": { await S.uploadOf(bucket!, b.key, b.uploadId); return { urls: Array.from({ length: Math.max(0, Math.min(100, b.to - b.from + 1)) }, (_, i) => S.signUrl(sp, "PUT", b.bucket, b.key, 21_600, { partNumber: String(b.from + i), uploadId: b.uploadId })) }; }
    case "finish": await S.uploadOf(bucket!, b.key, b.uploadId); return { url: S.signUrl(sp, "POST", b.bucket, b.key, 3600, { uploadId: b.uploadId }) };
    case "abort": await S.uploadOf(bucket!, b.key, b.uploadId); return S.abortUpload(b.uploadId);
    case "key": return S.createKey(sp, b); case "dropKey": return S.deleteKey(sp, b.id);
  } });
  return r ?? { ok: true };
});
