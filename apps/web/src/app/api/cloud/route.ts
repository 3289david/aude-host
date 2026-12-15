import { z } from "zod";
import * as C from "@aude/core/cloud";
import { apiUrl } from "@aude/core/env";
import { route, requireUser, requireVerifiedUser, body, rateLimit } from "@/lib/http";
import { run } from "@/lib/cloudHttp";
import { confirmIdentity } from "@/lib/reauth";

/** 콘솔이 읽는 것: ?s=서비스&… */
export const GET = route(async (req) => {
  const u = (await requireUser()).id, q = (k: string) => req.nextUrl.searchParams.get(k) || undefined;
  return run(async () => {
    switch (q("s")) {
      case "storage": return { buckets: await C.listBuckets(u), used: await C.storageUsed(u), limits: C.LIMITS, api: apiUrl() };
      case "objects": return C.listObjects(u, q("bucket") ?? "", { prefix: q("prefix"), after: q("after") });
      case "cron": return C.listCrons(u);
      case "runs": return C.cronRuns(u, q("id") ?? "");
      case "queue": return C.listQueues(u);
      case "messages": return C.peekQueue(u, q("name") ?? "");
      case "data": return C.kvTables(u);
      case "items": return C.kvList(u, q("table") ?? "", { prefix: q("prefix"), after: q("after") });
      case "secrets": return C.listSecrets(u);
      case "monitor": return C.listMonitors(u);
      case "logs": return C.readLogs(u, { stream: q("stream"), level: q("level"), q: q("q") });
      case "keys": return C.listKeys(u);
      default: return C.cloudSummary(u);
    }
  });
});
const s = (n: number) => z.string().max(n);
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("key.create"), name: s(60), scopes: z.array(s(20)).max(10), ips: z.array(s(45)).max(20).optional() }), z.object({ do: z.literal("key.delete"), id: s(60) }),
  z.object({ do: z.literal("bucket.create"), name: s(40), public: z.boolean() }), z.object({ do: z.literal("bucket.public"), name: s(40), on: z.boolean() }), z.object({ do: z.literal("bucket.delete"), name: s(40) }), z.object({ do: z.literal("object.delete"), bucket: s(40), key: s(500) }),
  z.object({ do: z.literal("cron.create"), name: s(60), cron: s(100), url: s(1000), method: z.enum(["GET", "POST"]), auth: s(1000).optional(), body: s(20_000).optional() }), z.object({ do: z.literal("cron.set"), id: s(60), on: z.boolean() }), z.object({ do: z.literal("cron.run"), id: s(60) }), z.object({ do: z.literal("cron.delete"), id: s(60) }),
  z.object({ do: z.literal("queue.create"), name: s(40), hideSec: z.number(), maxTries: z.number() }), z.object({ do: z.literal("queue.send"), name: s(40), body: s(65_536) }), z.object({ do: z.literal("queue.purge"), name: s(40) }), z.object({ do: z.literal("queue.retry"), name: s(40) }), z.object({ do: z.literal("queue.delete"), name: s(40) }),
  z.object({ do: z.literal("data.put"), table: s(40), key: s(300), value: z.unknown(), ttl: z.number().int().min(1).max(31_536_000).optional() }), z.object({ do: z.literal("data.delete"), table: s(40), key: s(300).optional() }),
  z.object({ do: z.literal("secret.put"), name: s(100), value: s(16_384) }), z.object({ do: z.literal("secret.read"), name: s(100), secret: s(200).optional() }), z.object({ do: z.literal("secret.delete"), name: s(100) }),
  z.object({ do: z.literal("monitor.create"), name: s(60), url: s(1000), everyMin: z.number() }), z.object({ do: z.literal("monitor.set"), id: s(60), on: z.boolean() }), z.object({ do: z.literal("monitor.delete"), id: s(60) }),
  z.object({ do: z.literal("logs.clear"), stream: s(40).optional() }),
]);
export const POST = route(async (req) => {
  const user = await requireVerifiedUser(), u = user.id;
  await rateLimit(`cloud-act:${u}`, 300, 600);
  const b = await body(req, Act);
  if (b.do === "secret.read") await confirmIdentity(user, b.secret);
  if (b.do === "cron.run") await rateLimit(`cron-run:${u}`, 20, 600);
  const r = await run<unknown>(() => {
    switch (b.do) {
      case "key.create": return C.createKey(u, b); case "key.delete": return C.deleteKey(u, b.id);
      case "bucket.create": return C.createBucket(u, b.name, b.public); case "bucket.public": return C.setBucketPublic(u, b.name, b.on); case "bucket.delete": return C.deleteBucket(u, b.name); case "object.delete": return C.deleteObject(u, b.bucket, b.key);
      case "cron.create": return C.createCron(u, b); case "cron.set": return C.setCron(u, b.id, b.on); case "cron.run": return C.runCronNow(u, b.id); case "cron.delete": return C.deleteCron(u, b.id);
      case "queue.create": return C.createQueue(u, b); case "queue.send": return C.sendMessage(u, b.name, b.body); case "queue.purge": return C.purgeQueue(u, b.name); case "queue.retry": return C.retryDead(u, b.name); case "queue.delete": return C.deleteQueue(u, b.name);
      case "data.put": return C.kvPut(u, b.table, b.key, b.value, b.ttl); case "data.delete": return C.kvDelete(u, b.table, b.key);
      case "secret.put": return C.putSecret(u, b.name, b.value); case "secret.read": return C.readSecret(u, b.name); case "secret.delete": return C.deleteSecret(u, b.name);
      case "monitor.create": return C.createMonitor(u, b); case "monitor.set": return C.setMonitor(u, b.id, b.on); case "monitor.delete": return C.deleteMonitor(u, b.id);
      case "logs.clear": return C.clearLogs(u, b.stream);
    }
  });
  return r ?? { ok: true };
});
