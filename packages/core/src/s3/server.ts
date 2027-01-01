// S3 호환 서버 (s3.audest.kr). AWS SDK · aws cli · rclone · Cyberduck 이 그대로 붙는다. 주소는 path 방식: https://s3.audest.kr/저장소/파일
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { appUrl, domainUrl } from "../env";
import { S3Error, unchunk, verify, type Signed } from "./sig";
import * as S from "./store";

const NS = 'xmlns="http://s3.amazonaws.com/doc/2006-03-01/"';
const x = (s: unknown) => String(s).replace(/[<>&"'\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c] ?? `&#x${c.charCodeAt(0).toString(16)};`);
const unx = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#x[0-9a-f]+|#\d+);/gi, (_m, e: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e.toLowerCase()] ?? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const tags = (s: string, n: string) => [...s.matchAll(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "g"))].map((m) => m[1]!);
const iso = (d: Date) => d.toISOString();
// 우리 도메인에서 바로 열려도 안전한 것만 보여 주고, HTML · SVG 같은 것은 내려받게 한다 (로그인 쿠키를 노리는 페이지를 막는다)
const INLINE = /^(image\/(png|jpeg|gif|webp|avif|x-icon|bmp)|video\/|audio\/|font\/|text\/(plain|css|csv)|application\/(pdf|json|octet-stream|zip|javascript))/;
const KEEP = ["cache-control", "content-disposition", "content-encoding", "content-language", "expires"];

type Ctx = { q: IncomingMessage; r: ServerResponse; h: (k: string) => string; p: URLSearchParams; has: (k: string) => boolean; bucket: string; key: string; sig: Signed | null; who: S.Who | null };
const xml = (c: Ctx, body: string, status = 200) => { c.r.writeHead(status, { "content-type": "application/xml" }); c.r.end(`<?xml version="1.0" encoding="UTF-8"?>\n${body}`); };
async function text(c: Ctx, max = 16_000_000): Promise<string> {
  const a: Buffer[] = []; let n = 0; const src = c.sig?.payload.startsWith("STREAMING-") ? c.q.pipe(unchunk(c.sig)) : c.q;
  for await (const d of src) { n += (d as Buffer).length; if (n > max) throw new S3Error("EntityTooLarge", "Too large"); a.push(d as Buffer); }
  const b = Buffer.concat(a); if (c.sig && /^[0-9a-f]{64}$/.test(c.sig.payload) && S.sha256hex(b) !== c.sig.payload) throw new S3Error("XAmzContentSHA256Mismatch", "The provided 'x-amz-content-sha256' header does not match what was computed."); return b.toString("utf8");
}
const bodyOpts = (c: Ctx) => ({ sha256: c.sig && /^[0-9a-f]{64}$/.test(c.sig.payload) ? c.sig.payload : undefined, md5: c.h("content-md5") || undefined, through: c.sig?.payload.startsWith("STREAMING-") ? unchunk(c.sig) : undefined });
function metaOf(c: Ctx): S.Meta {
  const meta: Record<string, string> = {}, headers: Record<string, string> = {}; let n = 0;
  for (const [k, v] of Object.entries(c.q.headers)) if (k.startsWith("x-amz-meta-") && typeof v === "string") { meta[k.slice(11)] = v; n += k.length + v.length; } if (n > 4096) throw new S3Error("MetadataTooLarge", "Your metadata headers exceed the maximum allowed metadata size");
  for (const k of KEEP) { let v = c.h(k); if (k === "content-encoding") v = v.split(",").map((s) => s.trim()).filter((s) => s && s !== "aws-chunked").join(","); if (v) headers[k] = v; }
  return { type: c.h("content-type").slice(0, 200) || "application/octet-stream", meta, headers };
}
/** 큰 파일을 합치거나 복사할 때: 오래 걸리면 빈칸을 보내 연결을 살려 둔다 (AWS 와 같은 방식. 그 뒤의 오류는 200 본문에 담긴다) */
async function slow(c: Ctx, work: () => Promise<string>) {
  const beat = setInterval(() => { if (!c.r.headersSent) { c.r.writeHead(200, { "content-type": "application/xml" }); c.r.write('<?xml version="1.0" encoding="UTF-8"?>\n'); } c.r.write(" "); }, Number(process.env.S3_BEAT_MS ?? 10_000));
  try { const body = await work(); clearInterval(beat); if (c.r.headersSent) c.r.end(body); else xml(c, body); }
  catch (e) { clearInterval(beat); if (!c.r.headersSent) throw e; const s = e instanceof S3Error ? e : new S3Error("InternalError", "We encountered an internal error. Please try again.", 500); if (!(e instanceof S3Error)) console.error("[s3]", e); c.r.end(`<Error><Code>${s.code}</Code><Message>${x(s.message)}</Message></Error>`); }
}
/** 이 키로 이 저장소에 할 수 있는지 */
async function own(c: Ctx, write: boolean) {
  if (!c.who) { await S.bucketBy(c.bucket); throw new S3Error("AccessDenied", "Access Denied", 403); }
  if ((write && !c.who.canWrite) || (c.who.buckets.length && !c.who.buckets.includes(c.bucket))) throw new S3Error("AccessDenied", "Access Denied", 403);
  return S.bucketBy(c.bucket, c.who.space);
}

async function service(c: Ctx) {
  if (!c.who) { c.r.writeHead(302, { location: appUrl("/storage") }); return c.r.end(); }
  const all = (await S.listBuckets(c.who.space)).filter((b) => !c.who!.buckets.length || c.who!.buckets.includes(b.name));
  xml(c, `<ListAllMyBucketsResult ${NS}><Owner><ID>${S.scopeOf(c.who.space)}</ID><DisplayName>audest</DisplayName></Owner><Buckets>${all.map((b) => `<Bucket><Name>${b.name}</Name><CreationDate>${iso(b.createdAt)}</CreationDate></Bucket>`).join("")}</Buckets></ListAllMyBucketsResult>`);
}
const NOT_SET: Record<string, [string, string]> = { policy: ["NoSuchBucketPolicy", "The bucket policy does not exist"], tagging: ["NoSuchTagSet", "The TagSet does not exist"], website: ["NoSuchWebsiteConfiguration", "The specified bucket does not have a website configuration"], encryption: ["ServerSideEncryptionConfigurationNotFoundError", "The server side encryption configuration was not found"], "object-lock": ["ObjectLockConfigurationNotFoundError", "Object Lock configuration does not exist for this bucket"], replication: ["ReplicationConfigurationNotFoundError", "The replication configuration was not found"], publicAccessBlock: ["NoSuchPublicAccessBlockConfiguration", "The public access block configuration was not found"] };

async function bucketOp(c: Ctx) {
  const m = c.q.method!;
  if (m === "PUT" && !c.has("cors") && !c.has("acl") && !c.has("lifecycle") && !c.p.toString()) { if (!c.who?.canWrite || c.who.buckets.length) throw new S3Error("AccessDenied", "Access Denied", 403); await text(c); await S.createBucket(c.who.space, c.bucket, c.h("x-amz-acl") === "public-read"); c.r.writeHead(200, { location: `/${c.bucket}` }); return c.r.end(); }
  const b = await own(c, m !== "GET" && m !== "HEAD" && !(m === "POST" && c.has("delete") && !c.who?.canWrite));
  if (m === "HEAD") { c.r.writeHead(200, { "x-amz-bucket-region": "auto" }); return c.r.end(); }
  if (m === "GET") {
    if (c.has("location")) return xml(c, `<LocationConstraint ${NS}>auto</LocationConstraint>`);
    if (c.has("versioning")) return xml(c, `<VersioningConfiguration ${NS}/>`);
    if (c.has("acl")) return xml(c, acl(S.scopeOf(c.who!.space), b.public));
    if (c.has("cors")) { if (!b.cors.length) throw new S3Error("NoSuchCORSConfiguration", "The CORS configuration does not exist", 404); return xml(c, `<CORSConfiguration ${NS}>${b.cors.map((r) => `<CORSRule>${r.origins.map((o) => `<AllowedOrigin>${x(o)}</AllowedOrigin>`).join("")}${r.methods.map((o) => `<AllowedMethod>${x(o)}</AllowedMethod>`).join("")}<AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader></CORSRule>`).join("")}</CORSConfiguration>`); }
    if (c.has("lifecycle")) { if (!b.expireDays) throw new S3Error("NoSuchLifecycleConfiguration", "The lifecycle configuration does not exist", 404); return xml(c, `<LifecycleConfiguration ${NS}><Rule><ID>expire</ID><Filter/><Status>Enabled</Status><Expiration><Days>${b.expireDays}</Days></Expiration></Rule></LifecycleConfiguration>`); }
    if (c.has("uploads")) return xml(c, `<ListMultipartUploadsResult ${NS}><Bucket>${c.bucket}</Bucket><MaxUploads>1000</MaxUploads><IsTruncated>false</IsTruncated>${(await S.uploadsOf(b)).map((u) => `<Upload><Key>${x(u.key)}</Key><UploadId>${u.id}</UploadId><StorageClass>STANDARD</StorageClass><Initiated>${iso(u.createdAt)}</Initiated></Upload>`).join("")}</ListMultipartUploadsResult>`);
    for (const [k, [code, msg]] of Object.entries(NOT_SET)) if (c.has(k)) throw new S3Error(code, msg, 404);
    const v2 = c.p.get("list-type") === "2", enc = c.p.get("encoding-type") === "url", e = (s: string) => x(enc ? encodeURIComponent(s).replace(/%2F/g, "/") : s), prefix = c.p.get("prefix") ?? "", delimiter = c.p.get("delimiter") ?? "", max = c.p.has("max-keys") ? Number(c.p.get("max-keys")) : 1000, token = c.p.get("continuation-token");
    if (!Number.isInteger(max) || max < 0) throw new S3Error("InvalidArgument", "Argument max-keys must be an integer between 0 and 2147483647");
    const after = v2 ? (token ? S.fromToken(token) : c.p.get("start-after") ?? "") : c.p.get("marker") ?? "", l = await S.list(b, { prefix, delimiter: delimiter || undefined, after, max });
    return xml(c, `<ListBucketResult ${NS}><Name>${c.bucket}</Name><Prefix>${e(prefix)}</Prefix>${delimiter ? `<Delimiter>${e(delimiter)}</Delimiter>` : ""}<MaxKeys>${max}</MaxKeys>${enc ? "<EncodingType>url</EncodingType>" : ""}<IsTruncated>${l.truncated}</IsTruncated>${v2 ? `<KeyCount>${l.files.length + l.folders.length}</KeyCount>${token ? `<ContinuationToken>${x(token)}</ContinuationToken>` : ""}${l.truncated ? `<NextContinuationToken>${S.tokenOf(l.next)}</NextContinuationToken>` : ""}` : `<Marker>${e(after)}</Marker>${l.truncated ? `<NextMarker>${e(l.next)}</NextMarker>` : ""}`}${l.files.map((o) => `<Contents><Key>${e(o.key)}</Key><LastModified>${iso(o.createdAt)}</LastModified><ETag>&quot;${o.etag}&quot;</ETag><Size>${o.size}</Size><StorageClass>STANDARD</StorageClass></Contents>`).join("")}${l.folders.map((f) => `<CommonPrefixes><Prefix>${e(f)}</Prefix></CommonPrefixes>`).join("")}</ListBucketResult>`);
  }
  if (m === "POST" && c.has("delete")) {
    if (!c.who!.canWrite) throw new S3Error("AccessDenied", "Access Denied", 403); const d = await text(c), keys = tags(d, "Object").map((o) => unx(tags(o, "Key")[0] ?? "")).filter(Boolean); if (!keys.length || keys.length > 1000) throw new S3Error("MalformedXML", "The XML you provided was not well-formed"); await S.remove(b, keys);
    return xml(c, `<DeleteResult ${NS}>${/<Quiet>true<\/Quiet>/.test(d) ? "" : keys.map((k) => `<Deleted><Key>${x(k)}</Key></Deleted>`).join("")}</DeleteResult>`);
  }
  if (m === "PUT" && c.has("cors")) { const rules = tags(await text(c), "CORSRule").slice(0, 20).map((r) => ({ origins: tags(r, "AllowedOrigin").map(unx), methods: tags(r, "AllowedMethod").map(unx) })); if (!rules.length) throw new S3Error("MalformedXML", "The XML you provided was not well-formed"); await S.updateBucket(b, { cors: rules }); return c.r.writeHead(200).end(); }
  if (m === "PUT" && c.has("acl")) { await text(c); const a = c.h("x-amz-acl"); if (!["private", "public-read"].includes(a)) throw new S3Error("NotImplemented", "Use x-amz-acl: private or public-read", 501); await S.updateBucket(b, { public: a === "public-read" }); return c.r.writeHead(200).end(); }
  if (m === "PUT" && c.has("lifecycle")) { const d = await text(c), days = Number(tags(d, "Days")[0]); if (tags(d, "Rule").length !== 1 || !(days >= 1 && days <= 3650) || /<(Transition|Prefix)>[^<]/.test(d)) throw new S3Error("NotImplemented", "Only one expiration rule for the whole bucket is supported", 501); await S.updateBucket(b, { expireDays: Math.round(days) }); return c.r.writeHead(200).end(); }
  if (m === "DELETE") { if (c.has("cors")) await S.updateBucket(b, { cors: [] }); else if (c.has("lifecycle")) await S.updateBucket(b, { expireDays: null }); else if (!c.p.toString()) await S.deleteBucket(b); else throw new S3Error("NotImplemented", "Not implemented", 501); return c.r.writeHead(204).end(); }
  throw new S3Error("NotImplemented", "A header or query you provided implies functionality that is not implemented.", 501);
}
const acl = (id: string, pub: boolean) => `<AccessControlPolicy ${NS}><Owner><ID>${id}</ID><DisplayName>audest</DisplayName></Owner><AccessControlList><Grant><Grantee xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="CanonicalUser"><ID>${id}</ID><DisplayName>audest</DisplayName></Grantee><Permission>FULL_CONTROL</Permission></Grant>${pub ? '<Grant><Grantee xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="Group"><URI>http://acs.amazonaws.com/groups/global/AllUsers</URI></Grantee><Permission>READ</Permission></Grant>' : ""}</AccessControlList></AccessControlPolicy>`;

async function source(c: Ctx) {
  const [p] = c.h("x-amz-copy-source").split("?"); let s: string; try { s = decodeURIComponent(p!).replace(/^\//, ""); } catch { throw new S3Error("InvalidArgument", "Invalid copy source"); } const i = s.indexOf("/"); if (i < 1) throw new S3Error("InvalidArgument", "Invalid copy source");
  const name = s.slice(0, i); if (c.who!.buckets.length && !c.who!.buckets.includes(name)) throw new S3Error("AccessDenied", "Access Denied", 403); return S.head(await S.bucketBy(name, c.who!.space), s.slice(i + 1));
}
async function objectOp(c: Ctx) {
  const m = c.q.method!, up = c.p.get("uploadId");
  if ((m === "GET" || m === "HEAD") && !up && !c.has("acl") && !c.has("tagging")) return getObject(c);
  const b = await own(c, m !== "GET");
  if (m === "GET" && up) { const u = await S.uploadOf(b, c.key, up), ps = await S.partsOf(u.id); return xml(c, `<ListPartsResult ${NS}><Bucket>${c.bucket}</Bucket><Key>${x(c.key)}</Key><UploadId>${up}</UploadId><StorageClass>STANDARD</StorageClass><MaxParts>10000</MaxParts><IsTruncated>false</IsTruncated>${ps.map((p) => `<Part><PartNumber>${p.n}</PartNumber><LastModified>${iso(p.createdAt)}</LastModified><ETag>&quot;${p.etag}&quot;</ETag><Size>${p.size}</Size></Part>`).join("")}</ListPartsResult>`); }
  if (m === "GET" && c.has("acl")) { await S.head(b, c.key); return xml(c, acl(S.scopeOf(c.who!.space), b.public)); }
  if (m === "GET" && c.has("tagging")) { await S.head(b, c.key); return xml(c, `<Tagging ${NS}><TagSet/></Tagging>`); }
  if (m === "POST" && c.has("uploads")) { await text(c); const u = await S.startUpload(b, c.key, metaOf(c)); return xml(c, `<InitiateMultipartUploadResult ${NS}><Bucket>${c.bucket}</Bucket><Key>${x(c.key)}</Key><UploadId>${u.id}</UploadId></InitiateMultipartUploadResult>`); }
  if (m === "POST" && up) {
    const u = await S.uploadOf(b, c.key, up), want = tags(await text(c), "Part").map((p) => ({ n: Number(tags(p, "PartNumber")[0]), etag: unx(tags(p, "ETag")[0] ?? "") }));
    return slow(c, async () => { const o = await S.finishUpload(b, u, want); return `<CompleteMultipartUploadResult ${NS}><Location>${x(S.publicUrl(c.bucket, c.key))}</Location><Bucket>${c.bucket}</Bucket><Key>${x(c.key)}</Key><ETag>&quot;${o.etag}&quot;</ETag></CompleteMultipartUploadResult>`; });
  }
  if (m === "PUT" && up) {
    await S.uploadOf(b, c.key, up); const n = Number(c.p.get("partNumber"));
    if (c.h("x-amz-copy-source")) { const s = await source(c), g = /^bytes=(\d+)-(\d+)$/.exec(c.h("x-amz-copy-source-range")), from = g ? Number(g[1]) : 0, to = g ? Number(g[2]) : s.size - 1; if (from > to || to >= s.size) throw new S3Error("InvalidArgument", "Invalid copy range"); return slow(c, async () => { const e = await S.putPart(b, up, n, S.read(s.id, from, to)); return `<CopyPartResult ${NS}><LastModified>${iso(new Date())}</LastModified><ETag>&quot;${e}&quot;</ETag></CopyPartResult>`; }); }
    const e = await S.putPart(b, up, n, c.q, bodyOpts(c)); c.r.writeHead(200, { etag: `"${e}"` }); return c.r.end();
  }
  if (m === "PUT" && (c.has("acl") || c.has("tagging"))) throw new S3Error("NotImplemented", "Set public access on the bucket", 501);
  if (m === "PUT" && c.h("x-amz-copy-source")) { const s = await source(c), re = c.h("x-amz-metadata-directive").toUpperCase() === "REPLACE"; return slow(c, async () => { const o = await S.copy(s, b, c.key, re ? metaOf(c) : null); return `<CopyObjectResult ${NS}><LastModified>${iso(o.createdAt)}</LastModified><ETag>&quot;${o.etag}&quot;</ETag></CopyObjectResult>`; }); }
  if (m === "PUT") { if (c.h("if-none-match") === "*" && await S.head(b, c.key).catch(() => null)) throw new S3Error("PreconditionFailed", "At least one of the pre-conditions you specified did not hold", 412); const o = await S.put(b, c.key, c.q, metaOf(c), bodyOpts(c)); c.r.writeHead(200, { etag: `"${o.etag}"` }); return c.r.end(); }
  if (m === "DELETE") { if (up) { await S.uploadOf(b, c.key, up); await S.abortUpload(up); } else await S.remove(b, [c.key]); return c.r.writeHead(204).end(); }
  throw new S3Error("MethodNotAllowed", "The specified method is not allowed against this resource.", 405);
}
async function getObject(c: Ctx) {
  let b: S.Bucket; if (c.who) b = await own(c, false); else { b = await S.bucketBy(c.bucket); if (!b.public) throw new S3Error("AccessDenied", "Access Denied", 403); }
  const o = await S.head(b, c.key), tag = `"${o.etag}"`, when = Math.floor(o.createdAt.getTime() / 1000) * 1000, has = (v: string) => v.split(",").some((s) => [tag, "*"].includes(s.trim().replace(/^W\//, "")));
  const browser = !c.who || !!c.sig?.presigned, over = (k: string) => (c.who ? c.p.get(`response-${k}`) ?? "" : "");
  const type = over("content-type") || o.type, safe = INLINE.test(type.toLowerCase());
  const H: Record<string, string | number> = { etag: tag, "last-modified": new Date(when).toUTCString(), "accept-ranges": "bytes", ...o.headers, ...Object.fromEntries(Object.entries(o.meta).map(([k, v]) => [`x-amz-meta-${k}`, v])) };
  for (const k of KEEP) if (over(k)) H[k] = over(k);
  H["content-type"] = browser && !safe ? "application/octet-stream" : type;
  if (browser) { H["content-security-policy"] = "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox"; if (!safe) H["content-disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(o.key.split("/").pop()!).replace(/['()*]/g, (s) => `%${s.charCodeAt(0).toString(16).toUpperCase()}`)}`; if (!c.who && !H["cache-control"]) H["cache-control"] = "public, max-age=300"; }
  if (c.h("if-match") && !has(c.h("if-match")) || !c.h("if-match") && c.h("if-unmodified-since") && when > Date.parse(c.h("if-unmodified-since"))) throw new S3Error("PreconditionFailed", "At least one of the pre-conditions you specified did not hold", 412);
  if (c.h("if-none-match") ? has(c.h("if-none-match")) : c.h("if-modified-since") && when <= Date.parse(c.h("if-modified-since"))) { c.r.writeHead(304, { etag: tag }); return c.r.end(); }
  let from = 0, to = o.size - 1, status = 200; const g = /^bytes=(\d*)-(\d*)$/.exec(c.h("range"));
  if (g && (g[1] || g[2]) && (!c.h("if-range") || c.h("if-range") === tag)) {
    if (g[1]) { from = Number(g[1]); if (g[2]) to = Math.min(to, Number(g[2])); } else from = Math.max(0, o.size - Number(g[2]));
    if (from > to) { c.r.setHeader("content-range", `bytes */${o.size}`); throw new S3Error("InvalidRange", "The requested range is not satisfiable", 416); } status = 206; H["content-range"] = `bytes ${from}-${to}/${o.size}`;
  }
  H["content-length"] = o.size ? to - from + 1 : 0; c.r.writeHead(status, H as never); if (c.q.method === "HEAD" || !o.size) return c.r.end();
  await pipeline(S.read(o.id, from, to), c.r).catch(() => undefined); // 손님이 중간에 끊어도 오류가 아니다
}

/** 웹 페이지에서 부를 때 (CORS). 콘솔은 늘, 다른 곳은 저장소 설정대로. 공개 파일 보기는 누구나 */
async function cors(q: IncomingMessage, r: ServerResponse, bucket: string): Promise<boolean> {
  const origin = q.headers.origin; if (!origin) return false; const method = (q.method === "OPTIONS" ? q.headers["access-control-request-method"] : q.method) ?? "GET";
  let ok = origin === new URL(appUrl()).origin || origin === new URL(domainUrl()).origin; // 저장소 화면과 웹호스팅 화면
  if (!ok && bucket) { const b = await S.bucketBy(bucket).catch(() => null); ok = !!b && (b.cors.some((c) => (c.methods.includes(method) || (method === "HEAD" && c.methods.includes("GET"))) && c.origins.some((o) => o === "*" || o === origin || (o.includes("*") && new RegExp(`^${o.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(origin)))) || (b.public && ["GET", "HEAD"].includes(method))); }
  if (!ok) return false;
  r.setHeader("access-control-allow-origin", origin); r.setHeader("vary", "Origin"); r.setHeader("access-control-expose-headers", "ETag, Content-Length, Content-Range, x-amz-request-id");
  if (q.method === "OPTIONS") { r.setHeader("access-control-allow-methods", "GET, HEAD, PUT, POST, DELETE"); r.setHeader("access-control-allow-headers", q.headers["access-control-request-headers"] ?? "*"); r.setHeader("access-control-max-age", "3600"); } return true;
}

const waiting = new WeakSet<IncomingMessage>();
async function handle(q: IncomingMessage, r: ServerResponse) {
  const id = randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase(); r.setHeader("x-amz-request-id", id); r.setHeader("x-content-type-options", "nosniff"); r.setHeader("server", "Audest");
  const [rawPath, rawQuery = ""] = (q.url ?? "/").split(/\?(.*)/s) as [string, string?]; let bucket = "", key = "";
  try {
    if (rawPath === "/health") return r.writeHead(200).end("ok");
    try { const s = rawPath.slice(1), i = s.indexOf("/"); bucket = decodeURIComponent(i < 0 ? s : s.slice(0, i)); key = i < 0 ? "" : decodeURIComponent(s.slice(i + 1)); } catch { throw new S3Error("InvalidURI", "Couldn't parse the specified URI."); }
    const allowed = await cors(q, r, bucket); if (q.method === "OPTIONS") { if (allowed) return r.writeHead(200).end(); throw new S3Error("AccessForbidden", "CORSResponse: This CORS request is not allowed.", 403); }
    const query = rawQuery.split("&").filter(Boolean).map((s) => { const i = s.indexOf("="), d = (v: string) => { try { return decodeURIComponent(v.replace(/\+/g, "%20")); } catch { throw new S3Error("InvalidURI", "Couldn't parse the specified URI."); } }; return i < 0 ? [d(s), ""] as [string, string] : [d(s.slice(0, i)), d(s.slice(i + 1))] as [string, string]; });
    const headers = Object.fromEntries(Object.entries(q.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : v])); let who: S.Who | null = null;
    const sig = await verify({ method: q.method!, rawPath, query, headers }, async (ak) => { const f = await S.whoIs(ak); who = f?.who ?? null; return f?.secret ?? null; });
    // x-id 는 AWS SDK 가 붙이는 이름표, X-Amz-* 는 서명이라 동작을 고를 때는 뺀다
    const p = new URLSearchParams(query.filter(([k]) => k !== "x-id" && !k.startsWith("X-Amz-"))), c: Ctx = { q, r, h: (k) => headers[k] ?? "", p, has: (k) => p.has(k), bucket, key, sig, who };
    if (!bucket) await service(c); else if (!key) await bucketOp(c); else await objectOp(c);
  } catch (e) {
    const s = e instanceof S3Error ? e : new S3Error("InternalError", "We encountered an internal error. Please try again.", 500); if (!(e instanceof S3Error)) console.error("[s3]", q.method, e instanceof Error ? e.message : e);
    if (r.headersSent) return r.destroy();
    // 아직 본문을 보내지 않았으면(Expect: 100-continue) 받지 않고 끝낸다. 이미 보내는 중이면 남은 것을 버린다
    if (waiting.has(q)) r.setHeader("connection", "close"); else q.resume();
    r.writeHead(s.status, { "content-type": "application/xml" }); r.end(q.method === "HEAD" ? undefined : `<?xml version="1.0" encoding="UTF-8"?>\n<Error><Code>${s.code}</Code><Message>${x(s.message)}</Message><Resource>${x(`/${bucket}${key ? `/${key}` : ""}`)}</Resource><RequestId>${id}</RequestId></Error>`);
  }
}
export function startS3(port = Number(process.env.S3_PORT ?? 3011)): Server {
  const s = createServer((q, r) => void handle(q, r));
  // 큰 파일은 "보내도 되나요?" 를 먼저 묻는다. 권한을 확인하고 실제로 읽기 시작할 때 답한다
  s.on("checkContinue", (q: IncomingMessage, r: ServerResponse) => {
    waiting.add(q); const read = q._read; q._read = function (n: number) { if (waiting.delete(q)) r.writeContinue(); read.call(this, n); }; void handle(q, r);
  }); s.requestTimeout = 0; s.headersTimeout = 30_000; s.keepAliveTimeout = 65_000;
  return s.listen(port, () => console.log(`[s3] :${port}`));
}
