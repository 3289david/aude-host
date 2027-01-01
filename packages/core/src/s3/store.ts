// Audest Storage: 저장소 · 파일 · 키. 파일은 STORAGE_DIR 에, 목록은 PostgreSQL 에 둔다.
// S3 서버(server.ts)와 콘솔(dash.audest.kr/storage)이 같은 함수를 쓴다.
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform, type Readable } from "node:stream";
import path from "node:path";
import { db, t, eq, and, asc, desc, lt, inArray, isNull, sql, count } from "@aude/db";
import { encrypt, decrypt } from "../security";
import { env, s3Url } from "../env";
import { canStore } from "./billing";
import { S3Error, presign, sha256hex } from "./sig";

export type Bucket = typeof t.storageBuckets.$inferSelect;
export type Obj = typeof t.storageObjects.$inferSelect;
export const STORAGE = { buckets: 20, keys: 20, minPart: 5 * 1048576 };
export const storageRoot = () => path.resolve(process.env.STORAGE_DIR ?? "data/storage");
const fileOf = (id: string) => path.join(storageRoot(), "objects", id.slice(0, 2), id);
const C = (x: unknown) => sql`${x} collate "C"`;
export const noKey = () => new S3Error("NoSuchKey", "The specified key does not exist.", 404);
export const noBucket = () => new S3Error("NoSuchBucket", "The specified bucket does not exist", 404);

// ───── 어디의 저장소인지 ─────
/** ws 가 없으면 userId 의 개인 저장소, 있으면 그 워크스페이스의 저장소 (userId 는 지금 쓰는 사람) */
export type Space = { userId: string; ws: string | null };
/** 요금 장부 · S3 Owner ID 로 쓰는 값 */
export const scopeOf = (s: Space) => s.ws ?? s.userId;
export const bucketScope = (b: { userId: string; workspaceId: string | null }) => b.workspaceId ?? b.userId;
export const inSpace = (b: { userId: string; workspaceId: string | null }, s: Space) => (s.ws ? b.workspaceId === s.ws : !b.workspaceId && b.userId === s.userId);
const bucketsIn = (s: Space) => (s.ws ? eq(t.storageBuckets.workspaceId, s.ws) : and(eq(t.storageBuckets.userId, s.userId), isNull(t.storageBuckets.workspaceId)));
const keysIn = (s: Space) => (s.ws ? eq(t.storageKeys.workspaceId, s.ws) : and(eq(t.storageKeys.userId, s.userId), isNull(t.storageKeys.workspaceId)));
/** 워크스페이스에서 이 사람이 할 수 있는 일. 멤버가 아니면 null */
async function wsRole(ws: string, userId: string) {
  const m = await db.query.workspaceMembers.findFirst({ where: and(eq(t.workspaceMembers.workspaceId, ws), eq(t.workspaceMembers.userId, userId)), columns: { role: true } });
  return m?.role ?? null;
}
const WRITERS = ["OWNER", "ADMIN", "MEMBER"];

// ───── 키 ─────
/** 콘솔이 브라우저에 주는 미리 서명한 주소용. 손님에게 보이지 않고 DB 에도 없다 */
const consoleSecret = (s: Space) => createHmac("sha256", env("ENCRYPTION_KEY")).update(s.ws ? `s3-console:${s.userId}:${s.ws}` : `s3-console:${s.userId}`).digest("hex");
const consoleKey = (s: Space) => (s.ws ? `ADCONSOLE.${s.userId}.${s.ws}` : `ADCONSOLE.${s.userId}`);
export type Who = { space: Space; canWrite: boolean; buckets: string[]; console: boolean };
export async function whoIs(accessKey: string): Promise<{ who: Who; secret: string } | null> {
  const alive = async (id: string) => { const u = await db.query.users.findFirst({ where: eq(t.users.id, id), columns: { banned: true, deletedAt: true } }); return !!u && !u.banned && !u.deletedAt; };
  if (accessKey.startsWith("ADCONSOLE.")) {
    const [userId = "", ws = null] = accessKey.slice(10).split("."), space: Space = { userId, ws }; if (!(await alive(userId))) return null;
    // 워크스페이스에서 나간 사람의 주소는 바로 못 쓴다
    const role = ws ? await wsRole(ws, userId) : "OWNER"; if (!role) return null;
    return { who: { space, canWrite: WRITERS.includes(role), buckets: [], console: true }, secret: consoleSecret(space) };
  }
  const k = await db.query.storageKeys.findFirst({ where: eq(t.storageKeys.accessKey, accessKey) }); if (!k || !(await alive(k.userId))) return null;
  // 워크스페이스 키는 만든 사람이 멤버로 남아 있을 때만
  if (k.workspaceId && !(await wsRole(k.workspaceId, k.userId))) return null;
  if (!k.lastUsedAt || Date.now() - k.lastUsedAt.getTime() > 60_000) await db.update(t.storageKeys).set({ lastUsedAt: new Date() }).where(eq(t.storageKeys.id, k.id));
  return { who: { space: { userId: k.userId, ws: k.workspaceId }, canWrite: !k.readOnly, buckets: k.buckets, console: false }, secret: decrypt(k.secret) };
}
export const listKeys = (s: Space) => db.select({ id: t.storageKeys.id, name: t.storageKeys.name, accessKey: t.storageKeys.accessKey, readOnly: t.storageKeys.readOnly, buckets: t.storageKeys.buckets, lastUsedAt: t.storageKeys.lastUsedAt, createdAt: t.storageKeys.createdAt }).from(t.storageKeys).where(keysIn(s)).orderBy(desc(t.storageKeys.createdAt));
export async function createKey(s: Space, b: { name: string; readOnly: boolean; buckets: string[] }) {
  if ((await listKeys(s)).length >= STORAGE.keys) throw new Error(`키는 ${STORAGE.keys}개까지 만들 수 있어요.`);
  const mine = (await listBuckets(s)).map((x) => x.name), buckets = b.buckets.filter((x) => mine.includes(x)); if (b.buckets.length !== buckets.length) throw new Error("버킷을 확인해 주세요.");
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567", accessKey = `AD${Array.from({ length: 18 }, () => A[randomInt(32)]).join("")}`, secret = randomBytes(30).toString("base64url");
  await db.insert(t.storageKeys).values({ userId: s.userId, workspaceId: s.ws, name: b.name.trim().slice(0, 60) || "키", accessKey, secret: encrypt(secret), readOnly: b.readOnly, buckets }); return { accessKey, secret };
}
export async function deleteKey(s: Space, id: string) { await db.delete(t.storageKeys).where(and(eq(t.storageKeys.id, id), keysIn(s))); }

// ───── 저장소 ─────
export async function usedBytes(s: Space) {
  const [a] = await db.select({ n: sql<string>`coalesce(sum(${t.storageObjects.size}), 0)`, files: count() }).from(t.storageObjects).innerJoin(t.storageBuckets, eq(t.storageBuckets.id, t.storageObjects.bucketId)).where(bucketsIn(s));
  const [p] = await db.select({ n: sql<string>`coalesce(sum(${t.storageParts.size}), 0)` }).from(t.storageParts).innerJoin(t.storageUploads, eq(t.storageUploads.id, t.storageParts.uploadId)).innerJoin(t.storageBuckets, eq(t.storageBuckets.id, t.storageUploads.bucketId)).where(bucketsIn(s));
  return { bytes: Number(a?.n ?? 0) + Number(p?.n ?? 0), files: a?.files ?? 0 };
}
export async function listBuckets(sp: Space) {
  const b = await db.select().from(t.storageBuckets).where(bucketsIn(sp)).orderBy(asc(t.storageBuckets.name)); if (!b.length) return [];
  const s = await db.select({ id: t.storageObjects.bucketId, files: count(), bytes: sql<string>`sum(${t.storageObjects.size})` }).from(t.storageObjects).where(inArray(t.storageObjects.bucketId, b.map((x) => x.id))).groupBy(t.storageObjects.bucketId);
  return b.map((x) => { const y = s.find((z) => z.id === x.id); return { ...x, files: y?.files ?? 0, bytes: Number(y?.bytes ?? 0) }; });
}
export async function createBucket(s: Space, name: string, isPublic = false) {
  if (!/^(?!xn--)(?!.*\.\.)[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(name) || /^\d+\.\d+\.\d+\.\d+$/.test(name)) throw new S3Error("InvalidBucketName", "이름은 영문 소문자, 숫자, - 로 3~63자예요.");
  const old = await db.query.storageBuckets.findFirst({ where: eq(t.storageBuckets.name, name) });
  if (old) throw inSpace(old, s) ? new S3Error("BucketAlreadyOwnedByYou", "이미 만든 버킷이에요.", 409) : new S3Error("BucketAlreadyExists", "다른 사람이 쓰는 이름이에요.", 409);
  if ((await db.select({ n: count() }).from(t.storageBuckets).where(bucketsIn(s)))[0]!.n >= STORAGE.buckets) throw new S3Error("TooManyBuckets", `버킷은 ${STORAGE.buckets}개까지 만들 수 있어요.`);
  const [b] = await db.insert(t.storageBuckets).values({ userId: s.userId, workspaceId: s.ws, name, public: isPublic }).onConflictDoNothing().returning(); if (!b) throw new S3Error("BucketAlreadyExists", "다른 사람이 쓰는 이름이에요.", 409); return b;
}
export async function bucketBy(name: string, s?: Space): Promise<Bucket> {
  const b = await db.query.storageBuckets.findFirst({ where: eq(t.storageBuckets.name, name) }); if (!b) throw noBucket();
  if (s !== undefined && !inSpace(b, s)) throw new S3Error("AccessDenied", "Access Denied", 403); return b;
}
export async function updateBucket(b: Bucket, p: { public?: boolean; cors?: Bucket["cors"]; expireDays?: number | null }) { await db.update(t.storageBuckets).set(p).where(eq(t.storageBuckets.id, b.id)); }
export async function deleteBucket(b: Bucket, force = false) {
  if (!force && (await db.select({ n: count() }).from(t.storageObjects).where(eq(t.storageObjects.bucketId, b.id)))[0]!.n) throw new S3Error("BucketNotEmpty", "The bucket you tried to delete is not empty", 409);
  const ups = await db.select({ id: t.storageUploads.id }).from(t.storageUploads).where(eq(t.storageUploads.bucketId, b.id)), files = await db.select({ id: t.storageObjects.id }).from(t.storageObjects).where(eq(t.storageObjects.bucketId, b.id));
  const parts = ups.length ? await db.select({ id: t.storageParts.id }).from(t.storageParts).where(inArray(t.storageParts.uploadId, ups.map((u) => u.id))) : [];
  // 버킷으로 연 무료 사이트가 있으면 주소도 지운다
  const open = await db.select({ recordId: t.bucketSites.recordId }).from(t.bucketSites).where(and(eq(t.bucketSites.bucketId, b.id), eq(t.bucketSites.free, true)));
  await db.delete(t.storageBuckets).where(eq(t.storageBuckets.id, b.id)); await wipe([...files, ...parts].map((f) => f.id));
  if (open.length) { const { dropFreeDns } = await import("../freeSites"); for (const x of open) await dropFreeDns(x.recordId); }
}
const wipe = async (ids: string[]) => { for (const id of ids) await rm(fileOf(id), { force: true }).catch(() => undefined); };

// ───── 파일 ─────
export function checkKey(key: string) { if (!key || Buffer.byteLength(key) > 1024) throw new S3Error("KeyTooLongError", "Your key is too long"); if (key.includes("\u0000")) throw new S3Error("InvalidArgument", "Invalid key"); return key; }
export async function head(b: Bucket, key: string): Promise<Obj> { const o = await db.query.storageObjects.findFirst({ where: and(eq(t.storageObjects.bucketId, b.id), eq(t.storageObjects.key, key)) }); if (!o) throw noKey(); return o; }
export const read = (id: string, start?: number, end?: number) => createReadStream(fileOf(id), start === undefined ? {} : { start, end });
/** 디스크에 받는다. 다 받은 뒤에만 이름을 바꿔서 끊긴 파일이 남지 않는다 */
async function save(src: Readable, o: { sha256?: string; md5?: string; through?: Transform; } = {}) {
  const id = randomUUID(), dst = fileOf(id), tmp = `${dst}.part`, md5 = createHash("md5"), sha = o.sha256 ? createHash("sha256") : null; let size = 0;
  await mkdir(path.dirname(dst), { recursive: true });
  const meter = new Transform({ highWaterMark: 1 << 20, transform(c: Buffer, _e, cb) { size += c.length; md5.update(c); sha?.update(c); cb(null, c); } });
  try {
    if (o.through) await pipeline(src, o.through, meter, createWriteStream(tmp)); else await pipeline(src, meter, createWriteStream(tmp));
    const etag = md5.digest();
    if (o.md5 && o.md5 !== etag.toString("base64")) throw new S3Error("BadDigest", "The Content-MD5 you specified did not match what we received.");
    if (sha && sha.digest("hex") !== o.sha256) throw new S3Error("XAmzContentSHA256Mismatch", "The provided 'x-amz-content-sha256' header does not match what was computed.");
    await rename(tmp, dst); return { id, size, etag: etag.toString("hex") };
  } catch (e) { await rm(tmp, { force: true }).catch(() => undefined); if (e instanceof S3Error) throw e; if ((e as { code?: string }).code === "ENOSPC") throw new S3Error("InsufficientStorage", "서버 디스크가 가득 찼어요.", 507); if ((e as { code?: string }).code === "ERR_STREAM_PREMATURE_CLOSE") throw new S3Error("IncompleteBody", "The request body terminated unexpectedly"); throw e; }
}
export type Meta = { type: string; meta: Record<string, string>; headers: Record<string, string> };
async function swap(b: Bucket, key: string, f: { id: string; size: number; etag: string }, m: Meta): Promise<Obj> {
  const { row, old } = await db.transaction(async (tx) => {
    // 같은 이름을 동시에 올려도 하나만 남게
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${b.id}/${key}`}, 0))`);
    const [old] = await tx.delete(t.storageObjects).where(and(eq(t.storageObjects.bucketId, b.id), eq(t.storageObjects.key, key))).returning({ id: t.storageObjects.id });
    const [row] = await tx.insert(t.storageObjects).values({ id: f.id, bucketId: b.id, key, size: f.size, etag: f.etag, ...m }).returning(); return { row: row!, old };
  }).catch(async (e) => { await wipe([f.id]); throw e; });
  if (old) await wipe([old.id]); return row;
}
export async function put(b: Bucket, key: string, src: Readable, m: Meta, o: { sha256?: string; md5?: string; through?: Transform } = {}) {
  checkKey(key); await canStore(bucketScope(b)); return swap(b, key, await save(src, o), m);
}
export async function copy(from: Obj, b: Bucket, key: string, m: Meta | null) { checkKey(key); await canStore(bucketScope(b)); return swap(b, key, await save(read(from.id)), m ?? { type: from.type, meta: from.meta, headers: from.headers }).then(async (o) => { if (from.etag.includes("-")) { await db.update(t.storageObjects).set({ etag: o.etag }).where(eq(t.storageObjects.id, o.id)); } return o; }); }
export async function remove(b: Bucket, keys: string[]) { if (!keys.length) return; const g = await db.delete(t.storageObjects).where(and(eq(t.storageObjects.bucketId, b.id), inArray(t.storageObjects.key, keys))).returning({ id: t.storageObjects.id }); await wipe(g.map((x) => x.id)); }
/** 폴더째 지우기 (콘솔) */
export async function removePrefix(b: Bucket, prefix: string) { const g = await db.delete(t.storageObjects).where(and(eq(t.storageObjects.bucketId, b.id), starts(prefix))).returning({ id: t.storageObjects.id }); await wipe(g.map((x) => x.id)); return g.length; }
const starts = (p: string) => sql`starts_with(${t.storageObjects.key}, ${p})`;

/** 목록: S3 와 같은 바이트 순서. delimiter 가 있으면 폴더처럼 묶는다 */
export async function list(b: Bucket, o: { prefix?: string; delimiter?: string; after?: string; max?: number }) {
  const max = Math.min(1000, Math.max(0, o.max ?? 1000)), prefix = o.prefix ?? "", files: Obj[] = [], folders: string[] = []; let cursor = o.after ?? "", more = false, last = "";
  if (!max) return { files, folders, truncated: false, next: "" };
  for (;;) {
    const rows = await db.select().from(t.storageObjects).where(and(eq(t.storageObjects.bucketId, b.id), prefix ? starts(prefix) : undefined, cursor ? sql`${C(t.storageObjects.key)} > ${cursor}` : undefined)).orderBy(sql`${t.storageObjects.key} collate "C"`).limit(1001);
    let skip = "";
    for (const r of rows) {
      const i = o.delimiter ? r.key.indexOf(o.delimiter, prefix.length) : -1, cp = i >= 0 ? r.key.slice(0, i + o.delimiter!.length) : "";
      if (cp && (cp === skip || cp === folders[folders.length - 1])) { cursor = r.key; skip = cp; continue; }
      if (files.length + folders.length >= max) { more = true; break; }
      if (cp) { folders.push(cp); skip = cp; last = `${cp}\u{10FFFF}`; } else { files.push(r); skip = ""; last = r.key; } cursor = r.key;
    }
    if (more || rows.length < 1001) break;
    if (skip) cursor = `${skip}\u{10FFFF}`; // 이 폴더의 나머지는 건너뛴다
  }
  return { files, folders, truncated: more, next: more ? last : "" };
}

// ───── 나눠 올리기 ─────
export async function startUpload(b: Bucket, key: string, m: Meta) { checkKey(key); await canStore(bucketScope(b)); const [u] = await db.insert(t.storageUploads).values({ bucketId: b.id, key, ...m }).returning(); return u!; }
export async function uploadOf(b: Bucket, key: string, id: string) { const u = await db.query.storageUploads.findFirst({ where: and(eq(t.storageUploads.id, id), eq(t.storageUploads.bucketId, b.id), eq(t.storageUploads.key, key)) }); if (!u) throw new S3Error("NoSuchUpload", "The specified upload does not exist.", 404); return u; }
export async function putPart(b: Bucket, uploadId: string, n: number, src: Readable, o: { sha256?: string; md5?: string; through?: Transform } = {}) {
  if (!(Number.isInteger(n) && n >= 1 && n <= 10_000)) throw new S3Error("InvalidArgument", "Part number must be an integer between 1 and 10000, inclusive");
  const f = await save(src, o), old = await db.transaction(async (tx) => { const [x] = await tx.delete(t.storageParts).where(and(eq(t.storageParts.uploadId, uploadId), eq(t.storageParts.n, n))).returning({ id: t.storageParts.id }); await tx.insert(t.storageParts).values({ id: f.id, uploadId, n, size: f.size, etag: f.etag }); return x; }).catch(async (e) => { await wipe([f.id]); throw e; });
  if (old) await wipe([old.id]); return f.etag;
}
export const partsOf = (uploadId: string) => db.select().from(t.storageParts).where(eq(t.storageParts.uploadId, uploadId)).orderBy(asc(t.storageParts.n));
export async function finishUpload(b: Bucket, u: typeof t.storageUploads.$inferSelect, want: { n: number; etag: string }[]) {
  const have = await partsOf(u.id), use = want.map((w) => { const p = have.find((x) => x.n === w.n); if (!p || p.etag !== w.etag.replace(/"/g, "")) throw new S3Error("InvalidPart", "One or more of the specified parts could not be found."); return p; });
  if (!use.length) throw new S3Error("MalformedXML", "You must specify at least one part"); if (want.some((w, i) => i && w.n <= want[i - 1]!.n)) throw new S3Error("InvalidPartOrder", "The list of parts was not in ascending order.");
  if (use.some((p, i) => i < use.length - 1 && p.size < STORAGE.minPart)) throw new S3Error("EntityTooSmall", "Your proposed upload is smaller than the minimum allowed size");
  const id = randomUUID(), dst = fileOf(id), tmp = `${dst}.part`; await mkdir(path.dirname(dst), { recursive: true });
  try { for (const [i, p] of use.entries()) await pipeline(read(p.id), createWriteStream(tmp, { flags: i ? "a" : "w" })); await rename(tmp, dst); } catch (e) { await rm(tmp, { force: true }).catch(() => undefined); throw e; }
  const etag = `${createHash("md5").update(Buffer.concat(use.map((p) => Buffer.from(p.etag, "hex")))).digest("hex")}-${use.length}`;
  const o = await swap(b, u.key, { id, size: use.reduce((s, p) => s + p.size, 0), etag }, { type: u.type, meta: u.meta, headers: u.headers });
  await db.delete(t.storageUploads).where(eq(t.storageUploads.id, u.id)); await wipe(have.map((p) => p.id)); return o;
}
export async function abortUpload(id: string) { const p = await partsOf(id); await db.delete(t.storageUploads).where(eq(t.storageUploads.id, id)); await wipe(p.map((x) => x.id)); }
export const uploadsOf = (b: Bucket) => db.select().from(t.storageUploads).where(eq(t.storageUploads.bucketId, b.id)).orderBy(asc(t.storageUploads.key)).limit(1000);

// ───── 콘솔 · 공유 링크 ─────
export const signUrl = (s: Space, method: string, bucket: string, key: string, seconds: number, query: Record<string, string> = {}) => presign({ endpoint: s3Url(), accessKey: consoleKey(s), secret: consoleSecret(s), method, path: `/${bucket}/${key}`, seconds, query });
export const publicUrl = (bucket: string, key: string) => `${s3Url()}/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;

/** 워커: 끝내지 않은 올리기(7일)와 자동 삭제 */
export async function cleanStorage() {
  for (const u of await db.select({ id: t.storageUploads.id }).from(t.storageUploads).where(lt(t.storageUploads.createdAt, new Date(Date.now() - 7 * 86_400_000)))) await abortUpload(u.id);
  for (const b of await db.select().from(t.storageBuckets).where(sql`${t.storageBuckets.expireDays} is not null`)) { const g = await db.delete(t.storageObjects).where(and(eq(t.storageObjects.bucketId, b.id), lt(t.storageObjects.createdAt, new Date(Date.now() - b.expireDays! * 86_400_000)))).returning({ id: t.storageObjects.id }); await wipe(g.map((x) => x.id)); }
}
/** 탈퇴: 개인 저장소를 지운다. 워크스페이스에 만든 버킷은 워크스페이스에 남는다 */
export async function deleteStorageOf(userId: string) {
  const me: Space = { userId, ws: null };
  for (const b of await db.select().from(t.storageBuckets).where(bucketsIn(me))) await deleteBucket(b, true);
  await db.delete(t.storageKeys).where(eq(t.storageKeys.userId, userId)); await db.delete(t.storageAccounts).where(eq(t.storageAccounts.scope, userId));
}
export const tokenOf = (s: string) => Buffer.from(s, "utf8").toString("base64url");
export const fromToken = (s: string) => Buffer.from(s, "base64url").toString("utf8");
export { sha256hex };
