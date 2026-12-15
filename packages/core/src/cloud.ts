// Audest Cloud: 저장소 · 예약 실행 · 대기열 · 데이터 · 비밀 보관함 · 상태 확인 · 로그 · 액세스 키.
// 모두 우리 서버(PostgreSQL 과 디스크)에서 돌아간다. 콘솔(/api/cloud)과 공개 API(/api/v1)가 같은 함수를 쓴다.
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Readable, Transform } from "node:stream";
import path from "node:path";
import { db, t, eq, and, or, desc, asc, lt, lte, gt, isNull, ilike, inArray, sql, count } from "@aude/db";
import { encrypt, decrypt, randomToken, sha256 } from "./security";
import { assertPublicUrl } from "./netGuard";
import { nextRun, parseCron } from "./cron";
import { notices } from "./notices";

export const SCOPES = ["storage", "queue", "data", "secrets", "logs", "mail"] as const;
export type Scope = (typeof SCOPES)[number];
/** 계정마다 쓸 수 있는 양 (모두 무료) */
export const LIMITS = { keys: 10, buckets: 10, storageMb: 1024, fileMb: 25, crons: 20, queues: 10, messages: 10_000, messageKb: 64, secrets: 100, secretKb: 16, monitors: 20, logs: 50_000, logDays: 7, kv: 10_000, kvKb: 64 } as const;

const NAME = /^[a-z0-9][a-z0-9_-]{1,38}[a-z0-9]$/;
const name = (raw: string) => { const n = raw.trim().toLowerCase(); if (!NAME.test(n)) throw new Error("이름은 영문 소문자, 숫자, - 로 3~40자예요."); return n; };
const label = (raw: string) => { const n = raw.trim(); if (!n || n.length > 60) throw new Error("이름을 60자 안으로 적어 주세요."); return n; };
const kb = (s: string) => Buffer.byteLength(s) / 1024;
const many = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
const full = (what: string, n: number) => new Error(`${what} ${n.toLocaleString("ko-KR")}개까지 만들 수 있어요.`);
const gone = () => new Error("찾을 수 없어요.");
const unique = (e: unknown) => /unique|duplicate/i.test(`${e instanceof Error ? e.message : e} ${(e as { cause?: Error })?.cause?.message ?? ""}`);

// ───── 액세스 키 ─────
export async function listKeys(userId: string) {
  return db.select({ id: t.cloudKeys.id, name: t.cloudKeys.name, hint: t.cloudKeys.hint, scopes: t.cloudKeys.scopes, ips: t.cloudKeys.ips, lastUsedAt: t.cloudKeys.lastUsedAt, createdAt: t.cloudKeys.createdAt }).from(t.cloudKeys).where(eq(t.cloudKeys.userId, userId)).orderBy(desc(t.cloudKeys.createdAt));
}
export async function createKey(userId: string, b: { name: string; scopes: string[]; ips?: string[] }) {
  if ((await listKeys(userId)).length >= LIMITS.keys) throw full("액세스 키는", LIMITS.keys);
  const scopes = SCOPES.filter((s) => b.scopes.includes(s)); if (!scopes.length) throw new Error("쓸 서비스를 골라 주세요.");
  const ips = [...new Set((b.ips ?? []).map((x) => x.trim()).filter(Boolean))].slice(0, 20); if (ips.some((x) => !/^[0-9a-f.:]{3,45}$/i.test(x))) throw new Error("IP 주소를 확인해 주세요.");
  const key = `adk_${randomToken(24)}`;
  await db.insert(t.cloudKeys).values({ userId, name: label(b.name), hash: sha256(key), hint: key.slice(-4), scopes, ips });
  return { key };
}
export async function deleteKey(userId: string, id: string) { await db.delete(t.cloudKeys).where(and(eq(t.cloudKeys.id, id), eq(t.cloudKeys.userId, userId))); }
/** 키 확인. 틀리면 null, 권한 · IP 가 안 맞으면 이유 */
export async function userOfKey(key: string, scope: Scope, ip: string): Promise<{ userId: string } | { error: string } | null> {
  if (!/^adk_[\w-]{20,}$/.test(key)) return null;
  const k = await db.query.cloudKeys.findFirst({ where: eq(t.cloudKeys.hash, sha256(key)) });
  const u = k && await db.query.users.findFirst({ where: eq(t.users.id, k.userId), columns: { banned: true, deletedAt: true } });
  if (!k || !u || u.banned || u.deletedAt) return null;
  if (k.ips.length && !k.ips.includes(ip.replace(/^::ffff:/, ""))) return { error: "이 IP 에서는 쓸 수 없는 키예요." };
  if (!k.scopes.includes(scope)) return { error: `이 키에는 ${scope} 권한이 없어요.` };
  if (!k.lastUsedAt || Date.now() - k.lastUsedAt.getTime() > 60_000) await db.update(t.cloudKeys).set({ lastUsedAt: new Date() }).where(eq(t.cloudKeys.id, k.id));
  return { userId: k.userId };
}

// ───── 저장소 ─────
const root = () => path.resolve(process.env.CLOUD_DIR ?? "data/cloud");
const fileOf = (id: string) => path.join(root(), id.slice(0, 2), id);
export async function storageUsed(userId: string) {
  const [r] = await db.select({ bytes: sql<string>`coalesce(sum(${t.cloudObjects.size}), 0)`, files: count() }).from(t.cloudObjects).innerJoin(t.cloudBuckets, eq(t.cloudBuckets.id, t.cloudObjects.bucketId)).where(eq(t.cloudBuckets.userId, userId));
  return { bytes: Number(r?.bytes ?? 0), files: r?.files ?? 0 };
}
export async function listBuckets(userId: string) {
  const b = await db.select().from(t.cloudBuckets).where(eq(t.cloudBuckets.userId, userId)).orderBy(asc(t.cloudBuckets.name));
  const s = b.length ? await db.select({ id: t.cloudObjects.bucketId, files: count(), bytes: sql<string>`sum(${t.cloudObjects.size})` }).from(t.cloudObjects).where(inArray(t.cloudObjects.bucketId, b.map((x) => x.id))).groupBy(t.cloudObjects.bucketId) : [];
  return b.map((x) => { const y = s.find((z) => z.id === x.id); return { id: x.id, name: x.name, public: x.public, files: y?.files ?? 0, bytes: Number(y?.bytes ?? 0), createdAt: x.createdAt }; });
}
export async function createBucket(userId: string, raw: string, isPublic: boolean) {
  if (await many(db.select({ n: count() }).from(t.cloudBuckets).where(eq(t.cloudBuckets.userId, userId))) >= LIMITS.buckets) throw full("저장소는", LIMITS.buckets);
  try { const [b] = await db.insert(t.cloudBuckets).values({ userId, name: name(raw), public: isPublic }).returning(); return b!; }
  catch (e) { throw unique(e) ? new Error("이미 쓰는 이름이에요.") : e; }
}
export async function bucketOf(userId: string, n: string) {
  const b = await db.query.cloudBuckets.findFirst({ where: and(eq(t.cloudBuckets.userId, userId), eq(t.cloudBuckets.name, n)) });
  if (!b) throw gone(); return b;
}
export async function setBucketPublic(userId: string, n: string, on: boolean) { const b = await bucketOf(userId, n); await db.update(t.cloudBuckets).set({ public: on }).where(eq(t.cloudBuckets.id, b.id)); }
export async function deleteBucket(userId: string, n: string) {
  const b = await bucketOf(userId, n), files = await db.select({ id: t.cloudObjects.id }).from(t.cloudObjects).where(eq(t.cloudObjects.bucketId, b.id));
  await db.delete(t.cloudBuckets).where(eq(t.cloudBuckets.id, b.id));
  for (const f of files) await rm(fileOf(f.id), { force: true }).catch(() => undefined);
}
export function cleanKey(raw: string) {
  const k = raw.replace(/\\/g, "/").replace(/^\/+/, "").normalize("NFC");
  if (!k || k.length > 500 || k.endsWith("/") || k.split("/").some((x) => !x || x === "." || x === "..") || /[\u0000-\u001f\u007f]/.test(k)) throw new Error("파일 이름을 확인해 주세요.");
  return k;
}
export async function listObjects(userId: string, bucket: string, o: { prefix?: string; after?: string; limit?: number } = {}) {
  const b = await bucketOf(userId, bucket), limit = Math.min(1000, Math.max(1, o.limit ?? 200));
  const like = o.prefix ? `${o.prefix.replace(/[\\%_]/g, "\\$&")}%` : null;
  const rows = await db.select({ key: t.cloudObjects.key, size: t.cloudObjects.size, type: t.cloudObjects.type, createdAt: t.cloudObjects.createdAt }).from(t.cloudObjects)
    .where(and(eq(t.cloudObjects.bucketId, b.id), like ? sql`${t.cloudObjects.key} like ${like}` : undefined, o.after ? gt(t.cloudObjects.key, o.after) : undefined)).orderBy(asc(t.cloudObjects.key)).limit(limit + 1);
  return { bucket: b.name, public: b.public, files: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1]!.key : null };
}
/** 올리기: 임시 파일에 다 받은 뒤 바꿔 끼운다 (끊겨도 예전 파일이 남는다) */
export async function putObject(userId: string, bucket: string, rawKey: string, type: string, data: ReadableStream<Uint8Array> | null) {
  const b = await bucketOf(userId, bucket), key = cleanKey(rawKey);
  if (!data) throw new Error("파일 내용이 없어요.");
  const old = await db.query.cloudObjects.findFirst({ where: and(eq(t.cloudObjects.bucketId, b.id), eq(t.cloudObjects.key, key)) });
  const left = LIMITS.storageMb * 1048576 - (await storageUsed(userId)).bytes + (old?.size ?? 0), max = Math.min(LIMITS.fileMb * 1048576, left);
  if (left <= 0) throw new Error("저장 공간이 가득 찼어요.");
  const id = randomUUID(), dst = fileOf(id), tmp = `${dst}.part`; let size = 0;
  await mkdir(path.dirname(dst), { recursive: true });
  const meter = new Transform({ transform(c: Buffer, _e, done) { size += c.length; done(size > max ? new Error(left < LIMITS.fileMb * 1048576 ? "저장 공간이 모자라요." : `파일 하나는 ${LIMITS.fileMb}MB까지 올릴 수 있어요.`) : null, c); } });
  try { await pipeline(Readable.fromWeb(data as never), meter, createWriteStream(tmp)); await rename(tmp, dst); } catch (e) { await rm(tmp, { force: true }).catch(() => undefined); throw e; }
  const t1 = /^[\w.+-]+\/[\w.+-]+$/.test(type.split(";")[0]!.trim()) ? type.split(";")[0]!.trim().toLowerCase() : "application/octet-stream";
  const prev = await db.transaction(async (tx) => {
    const [p] = await tx.delete(t.cloudObjects).where(and(eq(t.cloudObjects.bucketId, b.id), eq(t.cloudObjects.key, key))).returning({ id: t.cloudObjects.id });
    await tx.insert(t.cloudObjects).values({ id, bucketId: b.id, key, size, type: t1 }); return p;
  }).catch(async (e) => { await rm(dst, { force: true }).catch(() => undefined); throw e; });
  if (prev) await rm(fileOf(prev.id), { force: true }).catch(() => undefined);
  return { key, size, type: t1 };
}
/** userId 가 null 이면 공개 저장소만 */
export async function getObject(userId: string | null, bucket: string, rawKey: string) {
  const b = userId ? await bucketOf(userId, bucket) : await db.query.cloudBuckets.findFirst({ where: and(eq(t.cloudBuckets.name, bucket), eq(t.cloudBuckets.public, true)) });
  const o = b && await db.query.cloudObjects.findFirst({ where: and(eq(t.cloudObjects.bucketId, b.id), eq(t.cloudObjects.key, cleanKey(rawKey))) });
  if (!o || !(await stat(fileOf(o.id)).catch(() => null))) throw gone();
  return { ...o, stream: () => Readable.toWeb(createReadStream(fileOf(o.id))) as ReadableStream<Uint8Array> };
}
export async function deleteObject(userId: string, bucket: string, rawKey: string) {
  const b = await bucketOf(userId, bucket); const [o] = await db.delete(t.cloudObjects).where(and(eq(t.cloudObjects.bucketId, b.id), eq(t.cloudObjects.key, cleanKey(rawKey)))).returning();
  if (!o) throw gone(); await rm(fileOf(o.id), { force: true }).catch(() => undefined);
}

// ───── 예약 실행 ─────
export async function listCrons(userId: string) {
  const rows = await db.select().from(t.cloudCrons).where(eq(t.cloudCrons.userId, userId)).orderBy(desc(t.cloudCrons.createdAt));
  return rows.map(({ secret, ...c }) => ({ ...c, hasAuth: !!secret }));
}
export async function cronRuns(userId: string, id: string) {
  const c = await db.query.cloudCrons.findFirst({ where: and(eq(t.cloudCrons.id, id), eq(t.cloudCrons.userId, userId)) }); if (!c) throw gone();
  return db.select().from(t.cloudCronRuns).where(eq(t.cloudCronRuns.cronId, id)).orderBy(desc(t.cloudCronRuns.createdAt)).limit(30);
}
export async function createCron(userId: string, b: { name: string; cron: string; url: string; method: "GET" | "POST"; auth?: string; body?: string }) {
  if ((await listCrons(userId)).length >= LIMITS.crons) throw full("예약은", LIMITS.crons);
  parseCron(b.cron); const next = nextRun(b.cron); if (!next) throw new Error("이 시간은 돌아오지 않아요.");
  if (b.auth && /[\r\n]/.test(b.auth)) throw new Error("인증 값에 줄바꿈을 넣을 수 없어요.");
  await assertPublicUrl(b.url);
  await db.insert(t.cloudCrons).values({ userId, name: label(b.name), cron: b.cron.trim(), url: b.url, method: b.method, secret: b.auth ? encrypt(b.auth) : null, body: b.method === "POST" ? b.body || null : null, nextAt: next });
}
export async function setCron(userId: string, id: string, on: boolean) {
  const c = await db.query.cloudCrons.findFirst({ where: and(eq(t.cloudCrons.id, id), eq(t.cloudCrons.userId, userId)) }); if (!c) throw gone();
  await db.update(t.cloudCrons).set({ enabled: on, fails: 0, nextAt: on ? nextRun(c.cron) : null }).where(eq(t.cloudCrons.id, id));
}
export async function deleteCron(userId: string, id: string) { await db.delete(t.cloudCrons).where(and(eq(t.cloudCrons.id, id), eq(t.cloudCrons.userId, userId))); }
async function callCron(c: typeof t.cloudCrons.$inferSelect) {
  const at = Date.now(); let status = 0, error: string | null = null;
  try {
    const u = await assertPublicUrl(c.url);
    const r = await fetch(u, { method: c.method, redirect: "manual", signal: AbortSignal.timeout(30_000), body: c.method === "POST" ? c.body ?? "" : undefined, headers: { "user-agent": "Audest-Scheduler", "content-type": /^\s*[[{]/.test(c.body ?? "") ? "application/json" : "text/plain", ...(c.secret ? { authorization: decrypt(c.secret) } : {}) } });
    status = r.status; await r.body?.cancel();
  } catch (e) { error = e instanceof Error ? (e.name === "TimeoutError" ? "30초 안에 답이 없었어요." : e.message.slice(0, 200)) : "실패"; }
  const ok = status >= 200 && status < 400, fails = ok ? 0 : c.fails + 1, stop = fails >= 20;
  await db.insert(t.cloudCronRuns).values({ cronId: c.id, status, ms: Date.now() - at, error });
  await db.update(t.cloudCrons).set({ lastAt: new Date(), lastStatus: status, fails, ...(stop ? { enabled: false, nextAt: null } : {}) }).where(eq(t.cloudCrons.id, c.id));
  if (stop) { const u = await db.query.users.findFirst({ where: eq(t.users.id, c.userId) }); if (u) void notices.cloudCronStopped(u, { name: c.name }); }
  return { status, ok, error };
}
export async function runCronNow(userId: string, id: string) {
  const c = await db.query.cloudCrons.findFirst({ where: and(eq(t.cloudCrons.id, id), eq(t.cloudCrons.userId, userId)) }); if (!c) throw gone(); return callCron(c);
}

// ───── 대기열 ─────
export async function listQueues(userId: string) {
  return db.select({ id: t.cloudQueues.id, name: t.cloudQueues.name, hideSec: t.cloudQueues.hideSec, maxTries: t.cloudQueues.maxTries,
    waiting: sql<number>`count(${t.cloudMessages.id}) filter (where not ${t.cloudMessages.dead} and ${t.cloudMessages.visibleAt} <= now())::int`, working: sql<number>`count(${t.cloudMessages.id}) filter (where not ${t.cloudMessages.dead} and ${t.cloudMessages.visibleAt} > now())::int`, dead: sql<number>`count(${t.cloudMessages.id}) filter (where ${t.cloudMessages.dead})::int` })
    .from(t.cloudQueues).leftJoin(t.cloudMessages, eq(t.cloudMessages.queueId, t.cloudQueues.id)).where(eq(t.cloudQueues.userId, userId)).groupBy(t.cloudQueues.id).orderBy(asc(t.cloudQueues.name));
}
export async function createQueue(userId: string, b: { name: string; hideSec: number; maxTries: number }) {
  if ((await listQueues(userId)).length >= LIMITS.queues) throw full("대기열은", LIMITS.queues);
  try { await db.insert(t.cloudQueues).values({ userId, name: name(b.name), hideSec: Math.min(43_200, Math.max(1, Math.round(b.hideSec))), maxTries: Math.min(100, Math.max(1, Math.round(b.maxTries))) }); }
  catch (e) { throw unique(e) ? new Error("이미 있는 이름이에요.") : e; }
}
async function queueOf(userId: string, n: string) { const q = await db.query.cloudQueues.findFirst({ where: and(eq(t.cloudQueues.userId, userId), eq(t.cloudQueues.name, n)) }); if (!q) throw gone(); return q; }
export async function deleteQueue(userId: string, n: string) { await db.delete(t.cloudQueues).where(eq(t.cloudQueues.id, (await queueOf(userId, n)).id)); }
export async function sendMessage(userId: string, n: string, body: string, delaySec = 0) {
  const q = await queueOf(userId, n); if (!body || kb(body) > LIMITS.messageKb) throw new Error(`메시지는 ${LIMITS.messageKb}KB까지예요.`);
  if (await many(db.select({ n: count() }).from(t.cloudMessages).where(eq(t.cloudMessages.queueId, q.id))) >= LIMITS.messages) throw new Error("대기열이 가득 찼어요.");
  const [m] = await db.insert(t.cloudMessages).values({ queueId: q.id, body, visibleAt: new Date(Date.now() + Math.min(86_400, Math.max(0, delaySec)) * 1000) }).returning({ id: t.cloudMessages.id }); return { id: m!.id };
}
/** 받기: 받은 메시지는 잠시 숨겨진다. 시간 안에 지우지 않으면 다시 나오고, 너무 여러 번이면 실패함으로 간다 */
export async function receiveMessages(userId: string, n: string, max = 1) {
  const q = await queueOf(userId, n);
  return db.transaction(async (tx) => {
    const now = new Date(), live = and(eq(t.cloudMessages.queueId, q.id), eq(t.cloudMessages.dead, false), lte(t.cloudMessages.visibleAt, now));
    await tx.update(t.cloudMessages).set({ dead: true, receipt: null }).where(and(live, sql`${t.cloudMessages.tries} >= ${q.maxTries}`));
    const rows = await tx.select().from(t.cloudMessages).where(live).orderBy(asc(t.cloudMessages.createdAt)).limit(Math.min(10, Math.max(1, max))).for("update", { skipLocked: true });
    const out = [];
    for (const m of rows) { const receipt = randomToken(18); await tx.update(t.cloudMessages).set({ tries: m.tries + 1, receipt, visibleAt: new Date(now.getTime() + q.hideSec * 1000) }).where(eq(t.cloudMessages.id, m.id)); out.push({ id: m.id, body: m.body, tries: m.tries + 1, receipt, createdAt: m.createdAt }); }
    return out;
  });
}
export async function ackMessage(userId: string, n: string, receipt: string) {
  const q = await queueOf(userId, n); const r = await db.delete(t.cloudMessages).where(and(eq(t.cloudMessages.queueId, q.id), eq(t.cloudMessages.receipt, receipt))).returning({ id: t.cloudMessages.id }); if (!r.length) throw gone();
}
export async function peekQueue(userId: string, n: string) { const q = await queueOf(userId, n); return db.select({ id: t.cloudMessages.id, body: sql<string>`left(${t.cloudMessages.body}, 500)`, tries: t.cloudMessages.tries, dead: t.cloudMessages.dead, createdAt: t.cloudMessages.createdAt }).from(t.cloudMessages).where(eq(t.cloudMessages.queueId, q.id)).orderBy(desc(t.cloudMessages.createdAt)).limit(30); }
export async function purgeQueue(userId: string, n: string) { await db.delete(t.cloudMessages).where(eq(t.cloudMessages.queueId, (await queueOf(userId, n)).id)); }
export async function retryDead(userId: string, n: string) { await db.update(t.cloudMessages).set({ dead: false, tries: 0, visibleAt: new Date() }).where(and(eq(t.cloudMessages.queueId, (await queueOf(userId, n)).id), eq(t.cloudMessages.dead, true))); }

// ───── 데이터 (키 · 값) ─────
const alive = () => or(isNull(t.cloudKv.expiresAt), gt(t.cloudKv.expiresAt, new Date()));
const kvKey = (k: string) => { if (!k || k.length > 300) throw new Error("키는 300자까지예요."); return k; };
export async function kvTables(userId: string) { return db.select({ name: t.cloudKv.tbl, items: sql<number>`count(*)::int` }).from(t.cloudKv).where(and(eq(t.cloudKv.userId, userId), alive())).groupBy(t.cloudKv.tbl).orderBy(asc(t.cloudKv.tbl)); }
export async function kvList(userId: string, tbl: string, o: { prefix?: string; after?: string; limit?: number } = {}) {
  const limit = Math.min(1000, Math.max(1, o.limit ?? 100));
  const rows = await db.select({ key: t.cloudKv.key, value: t.cloudKv.value, expiresAt: t.cloudKv.expiresAt, updatedAt: t.cloudKv.updatedAt }).from(t.cloudKv).where(and(eq(t.cloudKv.userId, userId), eq(t.cloudKv.tbl, tbl), alive(), o.prefix ? sql`${t.cloudKv.key} like ${`${o.prefix.replace(/[\\%_]/g, "\\$&")}%`}` : undefined, o.after ? gt(t.cloudKv.key, o.after) : undefined)).orderBy(asc(t.cloudKv.key)).limit(limit + 1);
  return { items: rows.slice(0, limit), next: rows.length > limit ? rows[limit - 1]!.key : null };
}
export async function kvGet(userId: string, tbl: string, key: string) { const [r] = await db.select().from(t.cloudKv).where(and(eq(t.cloudKv.userId, userId), eq(t.cloudKv.tbl, tbl), eq(t.cloudKv.key, key), alive())); if (!r) throw gone(); return { key: r.key, value: r.value, expiresAt: r.expiresAt, updatedAt: r.updatedAt }; }
export async function kvPut(userId: string, tbl: string, key: string, value: unknown, ttlSec?: number) {
  if (value === undefined) throw new Error("값이 없어요."); const text = JSON.stringify(value); if (kb(text) > LIMITS.kvKb) throw new Error(`값은 ${LIMITS.kvKb}KB까지예요.`);
  const n = name(tbl), k = kvKey(key), v = { value: sql`${text}::jsonb`, expiresAt: ttlSec ? new Date(Date.now() + ttlSec * 1000) : null, updatedAt: new Date() };
  const had = await db.select({ key: t.cloudKv.key }).from(t.cloudKv).where(and(eq(t.cloudKv.userId, userId), eq(t.cloudKv.tbl, n), eq(t.cloudKv.key, k)));
  if (!had.length && await many(db.select({ n: count() }).from(t.cloudKv).where(eq(t.cloudKv.userId, userId))) >= LIMITS.kv) throw new Error(`데이터는 ${LIMITS.kv.toLocaleString("ko-KR")}개까지 넣을 수 있어요.`);
  await db.insert(t.cloudKv).values({ userId, tbl: n, key: k, ...v }).onConflictDoUpdate({ target: [t.cloudKv.userId, t.cloudKv.tbl, t.cloudKv.key], set: v });
}
export async function kvDelete(userId: string, tbl: string, key?: string) { await db.delete(t.cloudKv).where(and(eq(t.cloudKv.userId, userId), eq(t.cloudKv.tbl, tbl), key === undefined ? undefined : eq(t.cloudKv.key, key))); }

// ───── 비밀 보관함 ─────
export async function listSecrets(userId: string) { return db.select({ name: t.cloudSecrets.name, version: t.cloudSecrets.version, readAt: t.cloudSecrets.readAt, updatedAt: t.cloudSecrets.updatedAt }).from(t.cloudSecrets).where(eq(t.cloudSecrets.userId, userId)).orderBy(asc(t.cloudSecrets.name)); }
export async function putSecret(userId: string, raw: string, value: string) {
  const n = raw.trim(); if (!/^[A-Za-z][A-Za-z0-9_./-]{0,99}$/.test(n)) throw new Error("이름은 영문으로 시작하고 숫자, _ . / - 를 쓸 수 있어요.");
  if (!value || kb(value) > LIMITS.secretKb) throw new Error(`값은 ${LIMITS.secretKb}KB까지예요.`);
  const all = await listSecrets(userId); if (!all.some((s) => s.name === n) && all.length >= LIMITS.secrets) throw full("비밀 값은", LIMITS.secrets);
  await db.insert(t.cloudSecrets).values({ userId, name: n, value: encrypt(value) }).onConflictDoUpdate({ target: [t.cloudSecrets.userId, t.cloudSecrets.name], set: { value: encrypt(value), version: sql`${t.cloudSecrets.version} + 1`, updatedAt: new Date() } });
}
export async function readSecret(userId: string, n: string) { const [s] = await db.update(t.cloudSecrets).set({ readAt: new Date() }).where(and(eq(t.cloudSecrets.userId, userId), eq(t.cloudSecrets.name, n))).returning(); if (!s) throw gone(); return { name: s.name, value: decrypt(s.value), version: s.version }; }
export async function deleteSecret(userId: string, n: string) { await db.delete(t.cloudSecrets).where(and(eq(t.cloudSecrets.userId, userId), eq(t.cloudSecrets.name, n))); }

// ───── 상태 확인 ─────
export async function listMonitors(userId: string) {
  const rows = await db.select().from(t.cloudMonitors).where(eq(t.cloudMonitors.userId, userId)).orderBy(asc(t.cloudMonitors.name)); if (!rows.length) return [];
  const ids = rows.map((m) => m.id), day = new Date(Date.now() - 86_400_000);
  const s = await db.select({ id: t.cloudChecks.monitorId, n: count(), ok: sql<number>`count(*) filter (where ${t.cloudChecks.ok})::int`, ms: sql<number>`coalesce(avg(${t.cloudChecks.ms}) filter (where ${t.cloudChecks.ok}), 0)::int` }).from(t.cloudChecks).where(and(inArray(t.cloudChecks.monitorId, ids), gt(t.cloudChecks.createdAt, new Date(Date.now() - 30 * 86_400_000)))).groupBy(t.cloudChecks.monitorId);
  const recent = await db.select({ id: t.cloudChecks.monitorId, ok: t.cloudChecks.ok, ms: t.cloudChecks.ms, at: t.cloudChecks.createdAt }).from(t.cloudChecks).where(and(inArray(t.cloudChecks.monitorId, ids), gt(t.cloudChecks.createdAt, day))).orderBy(asc(t.cloudChecks.createdAt)).limit(20_000);
  return rows.map((m) => {
    const a = s.find((x) => x.id === m.id), mine = recent.filter((x) => x.id === m.id);
    // 24시간을 48칸으로: 한 번이라도 실패했으면 빨강
    const bars = Array.from({ length: 48 }, (_, i) => { const from = day.getTime() + i * 1800_000, c = mine.filter((x) => x.at.getTime() >= from && x.at.getTime() < from + 1800_000); return c.length ? c.every((x) => x.ok) : null; });
    return { ...m, uptime: a?.n ? Math.floor((a.ok / a.n) * 10_000) / 100 : null, avgMs: a?.ms ?? null, bars };
  });
}
export async function createMonitor(userId: string, b: { name: string; url: string; everyMin: number }) {
  if (await many(db.select({ n: count() }).from(t.cloudMonitors).where(eq(t.cloudMonitors.userId, userId))) >= LIMITS.monitors) throw full("상태 확인은", LIMITS.monitors);
  await assertPublicUrl(b.url); await db.insert(t.cloudMonitors).values({ userId, name: label(b.name), url: b.url, everyMin: [1, 5, 10, 30, 60].includes(b.everyMin) ? b.everyMin : 5 });
}
export async function setMonitor(userId: string, id: string, on: boolean) { await db.update(t.cloudMonitors).set({ enabled: on, nextAt: new Date(), fails: 0 }).where(and(eq(t.cloudMonitors.id, id), eq(t.cloudMonitors.userId, userId))); }
export async function deleteMonitor(userId: string, id: string) { await db.delete(t.cloudMonitors).where(and(eq(t.cloudMonitors.id, id), eq(t.cloudMonitors.userId, userId))); }
async function check(m: typeof t.cloudMonitors.$inferSelect) {
  const at = Date.now(); let status = 0;
  try { const r = await fetch(await assertPublicUrl(m.url), { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "user-agent": "Audest-Monitor" } }); status = r.status; await r.body?.cancel(); } catch { /* 연결 실패 */ }
  const ok = status > 0 && status < 400, ms = Date.now() - at, fails = ok ? 0 : m.fails + 1;
  // 한 번 실패로는 알리지 않는다 (잠깐 끊김). 두 번 이어지면 멈춘 것으로 본다
  const up = ok ? true : fails >= 2 ? false : m.up, flipped = up !== m.up && up !== null && !(m.up === null && up);
  await db.insert(t.cloudChecks).values({ monitorId: m.id, ok, ms, status });
  await db.update(t.cloudMonitors).set({ up, fails, lastMs: ms, lastStatus: status, lastAt: new Date(), downSince: up === false ? m.downSince ?? new Date() : null }).where(eq(t.cloudMonitors.id, m.id));
  if (flipped) { const u = await db.query.users.findFirst({ where: eq(t.users.id, m.userId) }); if (u) void notices.cloudMonitor(u, { name: m.name, url: m.url, up: !!up, status }); }
}

// ───── 로그 ─────
const LEVELS = ["debug", "info", "warn", "error"];
export async function writeLogs(userId: string, stream: string, lines: { level?: string; message: string }[]) {
  const s = name(stream), rows = lines.slice(0, 500).map((l) => ({ userId, stream: s, level: LEVELS.includes(l.level ?? "") ? l.level! : "info", message: String(l.message).slice(0, 8000) })).filter((l) => l.message);
  if (!rows.length) throw new Error("로그가 없어요.");
  if (await many(db.select({ n: count() }).from(t.cloudLogs).where(eq(t.cloudLogs.userId, userId))) + rows.length > LIMITS.logs) throw new Error("로그가 가득 찼어요. 오래된 로그는 7일 뒤 지워져요.");
  const now = Date.now(); await db.insert(t.cloudLogs).values(rows.map((r, i) => ({ ...r, createdAt: new Date(now + i / 1000) }))); return { saved: rows.length };
}
export async function readLogs(userId: string, o: { stream?: string; level?: string; q?: string } = {}) {
  const streams = (await db.selectDistinct({ s: t.cloudLogs.stream }).from(t.cloudLogs).where(eq(t.cloudLogs.userId, userId))).map((x) => x.s).sort();
  const rows = await db.select().from(t.cloudLogs).where(and(eq(t.cloudLogs.userId, userId), o.stream ? eq(t.cloudLogs.stream, o.stream) : undefined, o.level ? eq(t.cloudLogs.level, o.level) : undefined, o.q ? ilike(t.cloudLogs.message, `%${o.q.replace(/[\\%_]/g, "\\$&")}%`) : undefined)).orderBy(desc(t.cloudLogs.createdAt)).limit(200);
  return { streams, rows: rows.map(({ userId: _u, ...r }) => r) };
}
export async function clearLogs(userId: string, stream?: string) { await db.delete(t.cloudLogs).where(and(eq(t.cloudLogs.userId, userId), stream ? eq(t.cloudLogs.stream, stream) : undefined)); }

// ───── 요약 · 워커 · 탈퇴 ─────
export async function cloudSummary(userId: string) {
  const n = (tb: typeof t.cloudCrons | typeof t.cloudSecrets | typeof t.cloudLogs | typeof t.cloudKv | typeof t.cloudKeys) => many(db.select({ n: count() }).from(tb).where(eq(tb.userId, userId)));
  const [s, crons, queues, kv, secrets, monitors, logs, keys] = await Promise.all([storageUsed(userId), n(t.cloudCrons), listQueues(userId), n(t.cloudKv), n(t.cloudSecrets), db.select({ up: t.cloudMonitors.up }).from(t.cloudMonitors).where(eq(t.cloudMonitors.userId, userId)), n(t.cloudLogs), n(t.cloudKeys)]);
  return { storage: s, crons, queues: queues.length, waiting: queues.reduce((a, q) => a + q.waiting, 0), kv, secrets, monitors: monitors.length, down: monitors.filter((m) => m.up === false).length, logs, keys, limits: LIMITS };
}
async function pool<T>(items: T[], size: number, fn: (x: T) => Promise<unknown>) { const q = [...items]; await Promise.all(Array.from({ length: Math.min(size, q.length) }, async () => { for (let x = q.shift(); x; x = q.shift()) await fn(x).catch((e) => console.error("[cloud]", e instanceof Error ? e.message : e)); })); }
/** 워커가 15초마다: 때가 된 예약과 상태 확인. 다음 시각을 먼저 적어서 두 번 돌지 않는다 */
export async function runCloud(now = new Date()) {
  const crons = await db.select().from(t.cloudCrons).where(and(eq(t.cloudCrons.enabled, true), lte(t.cloudCrons.nextAt, now))).limit(200), mine: typeof crons = [];
  for (const c of crons) { const [won] = await db.update(t.cloudCrons).set({ nextAt: nextRun(c.cron, now) }).where(and(eq(t.cloudCrons.id, c.id), lte(t.cloudCrons.nextAt, now))).returning(); if (won) mine.push(won); }
  const mons = await db.select().from(t.cloudMonitors).where(and(eq(t.cloudMonitors.enabled, true), lte(t.cloudMonitors.nextAt, now))).limit(500), due: typeof mons = [];
  for (const m of mons) { const [won] = await db.update(t.cloudMonitors).set({ nextAt: new Date(now.getTime() + m.everyMin * 60_000) }).where(and(eq(t.cloudMonitors.id, m.id), lte(t.cloudMonitors.nextAt, now))).returning(); if (won) due.push(won); }
  await Promise.all([pool(mine, 10, callCron), pool(due, 20, check)]);
}
export async function cleanCloud() {
  const ago = (d: number) => new Date(Date.now() - d * 86_400_000);
  await db.delete(t.cloudLogs).where(lt(t.cloudLogs.createdAt, ago(LIMITS.logDays))); await db.delete(t.cloudCronRuns).where(lt(t.cloudCronRuns.createdAt, ago(14)));
  await db.delete(t.cloudChecks).where(lt(t.cloudChecks.createdAt, ago(30))); await db.delete(t.cloudMessages).where(lt(t.cloudMessages.createdAt, ago(14))); await db.delete(t.cloudKv).where(lt(t.cloudKv.expiresAt, new Date()));
}
export async function deleteCloudOf(userId: string) {
  for (const b of await listBuckets(userId)) await deleteBucket(userId, b.name);
  for (const tb of [t.cloudKeys, t.cloudCrons, t.cloudQueues, t.cloudSecrets, t.cloudMonitors, t.cloudLogs, t.cloudKv]) await db.delete(tb).where(eq(tb.userId, userId));
}
