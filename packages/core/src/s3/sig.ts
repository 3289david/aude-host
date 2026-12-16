// AWS Signature V4 확인 (S3 규칙). 헤더 서명 · 미리 서명한 주소 · 조각 서명(aws-chunked)을 모두 받는다.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { crc32 } from "node:zlib";
import { Transform } from "node:stream";

export class S3Error extends Error { constructor(public code: string, message: string, public status = 400) { super(message); } }
export const hmac = (k: string | Buffer, s: string) => createHmac("sha256", k).update(s, "utf8").digest();
export const sha256hex = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const EMPTY = sha256hex(""), ALGO = "AWS4-HMAC-SHA256";
export const signingKey = (secret: string, date: string, region: string) => hmac(hmac(hmac(hmac(`AWS4${secret}`, date), region), "s3"), "aws4_request");

export type Req = { method: string; /** 물음표 앞, 온 그대로 */ rawPath: string; query: [string, string][]; headers: Record<string, string | undefined> };
export type Signed = { accessKey: string; presigned: boolean; payload: string; /** 조각 서명을 이어서 확인할 때 */ seed: string; key: Buffer; scope: string; time: string };

/** 경로는 한 번 풀었다가 AWS 방식으로 다시 적는다 (프로그램마다 인코딩이 조금씩 다르다) */
const canonicalPath = (raw: string) => raw.split("/").map((x) => { try { return enc(decodeURIComponent(x)); } catch { throw new S3Error("InvalidURI", "Couldn't parse the specified URI."); } }).join("/") || "/";
const at = (s: string) => { const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(s); if (!m) throw new S3Error("AccessDenied", "Invalid date", 403); return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!); };

/** 서명이 없으면 null (공개 파일). 틀리면 오류 */
export async function verify(r: Req, secretOf: (accessKey: string) => Promise<string | null>): Promise<Signed | null> {
  const q = new Map(r.query), h = (k: string) => r.headers[k] ?? "", auth = h("authorization");
  let cred: string, names: string[], given: string, time: string, payload: string, presigned = false;
  if (auth) {
    const m = /^AWS4-HMAC-SHA256\s+Credential=([^,\s]+),\s*SignedHeaders=([^,\s]+),\s*Signature=([0-9a-f]{64})$/.exec(auth.trim());
    if (!m) throw new S3Error("InvalidRequest", "Please use AWS4-HMAC-SHA256.");
    [, cred, given] = [m[0], m[1]!, m[3]!]; names = m[2]!.split(";"); time = h("x-amz-date") || (h("date") ? new Date(h("date")).toISOString().replace(/[-:]|\.\d{3}/g, "") : ""); payload = h("x-amz-content-sha256") || "UNSIGNED-PAYLOAD";
    if (Math.abs(Date.now() - at(time)) > 15 * 60_000) throw new S3Error("RequestTimeTooSkewed", "The difference between the request time and the current time is too large.", 403);
  } else if (q.get("X-Amz-Algorithm") === ALGO) {
    presigned = true; cred = q.get("X-Amz-Credential") ?? ""; names = (q.get("X-Amz-SignedHeaders") ?? "").split(";"); given = q.get("X-Amz-Signature") ?? ""; time = q.get("X-Amz-Date") ?? ""; payload = q.get("X-Amz-Content-Sha256") || h("x-amz-content-sha256") || "UNSIGNED-PAYLOAD";
    const life = Number(q.get("X-Amz-Expires")), t = at(time); if (!(life > 0 && life <= 604_800)) throw new S3Error("AuthorizationQueryParametersError", "X-Amz-Expires must be between 1 and 604800 seconds");
    if (Date.now() > t + life * 1000 || t > Date.now() + 15 * 60_000) throw new S3Error("AccessDenied", "Request has expired", 403);
  } else if (q.has("AWSAccessKeyId") || q.has("X-Amz-Algorithm")) throw new S3Error("InvalidRequest", "Please use AWS4-HMAC-SHA256.");
  else return null;
  const [accessKey, date, region, service, end] = cred.split("/");
  if (!accessKey || service !== "s3" || end !== "aws4_request" || !date || !time.startsWith(date) || !names.includes("host")) throw new S3Error("AuthorizationHeaderMalformed", "The authorization is malformed.");
  const secret = await secretOf(accessKey); if (!secret) throw new S3Error("InvalidAccessKeyId", "The AWS Access Key Id you provided does not exist in our records.", 403);
  const query = r.query.filter(([k]) => k !== "X-Amz-Signature").map(([k, v]) => [enc(k), enc(v)] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join("&");
  const canonical = [r.method, canonicalPath(r.rawPath), query, ...names.map((n) => `${n}:${(r.headers[n] ?? "").trim().replace(/\s+/g, " ")}`), "", names.join(";"), payload].join("\n");
  const scope = `${date}/${region}/s3/aws4_request`, key = signingKey(secret, date, region ?? "");
  const want = hmac(key, [ALGO, time, scope, sha256hex(canonical)].join("\n")).toString("hex");
  if (!same(want, given)) throw new S3Error("SignatureDoesNotMatch", "The request signature we calculated does not match the signature you provided. Check your key and signing method.", 403);
  return { accessKey, presigned, payload, seed: given, key, scope, time };
}

/** 미리 서명한 주소 만들기 (콘솔의 올리기 · 받기 · 공유 링크) */
export function presign(o: { endpoint: string; accessKey: string; secret: string; method: string; path: string; query?: Record<string, string>; seconds: number; region?: string }): string {
  const u = new URL(o.endpoint), time = new Date().toISOString().replace(/[-:]|\.\d{3}/g, ""), date = time.slice(0, 8), region = o.region ?? "auto", path = `${u.pathname.replace(/\/$/, "")}${o.path.split("/").map(enc).join("/")}`;
  const q = { ...o.query, "X-Amz-Algorithm": ALGO, "X-Amz-Credential": `${o.accessKey}/${date}/${region}/s3/aws4_request`, "X-Amz-Date": time, "X-Amz-Expires": String(o.seconds), "X-Amz-SignedHeaders": "host" };
  const query = Object.entries(q).map(([k, v]) => [enc(k), enc(v)] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("&");
  const sig = hmac(signingKey(o.secret, date, region), [ALGO, time, `${date}/${region}/s3/aws4_request`, sha256hex([o.method, path, query, `host:${u.host}`, "", "host", "UNSIGNED-PAYLOAD"].join("\n"))].join("\n")).toString("hex");
  return `${u.origin}${path}?${query}&X-Amz-Signature=${sig}`;
}

/** aws-chunked 본문 풀기: "크기;chunk-signature=…\r\n데이터\r\n" 이 이어지고 끝에 체크섬이 올 수 있다 */
export function unchunk(s: Signed): Transform {
  const signed = s.payload.startsWith("STREAMING-AWS4-HMAC-SHA256-PAYLOAD"); let buf: Buffer = Buffer.alloc(0), left = -1, sig = "", prev = s.seed, hash = createHash("sha256"), crc = 0, done = false, tail = "";
  const fail = (m: string) => new S3Error("InvalidRequest", m);
  const check = () => { if (!signed) return; const want = hmac(s.key, ["AWS4-HMAC-SHA256-PAYLOAD", s.time, s.scope, prev, EMPTY, hash.digest("hex")].join("\n")).toString("hex"); if (!same(want, sig)) throw new S3Error("SignatureDoesNotMatch", "A chunk signature does not match.", 403); prev = want; hash = createHash("sha256"); };
  return new Transform({
    transform(c: Buffer, _e, cb) {
      try {
        buf = buf.length ? Buffer.concat([buf, c]) : c;
        while (buf.length) {
          if (done) { tail += buf.toString("latin1"); if (tail.length > 8192) throw fail("trailer too long"); buf = Buffer.alloc(0); break; }
          if (left < 0) {
            const i = buf.indexOf("\r\n"); if (i < 0) { if (buf.length > 1024) throw fail("bad chunk header"); break; }
            const m = /^([0-9a-fA-F]{1,8})(?:;chunk-signature=([0-9a-f]{64}))?$/.exec(buf.toString("latin1", 0, i)); if (!m || (signed && !m[2])) throw fail("bad chunk header");
            left = parseInt(m[1]!, 16); sig = m[2] ?? ""; buf = buf.subarray(i + 2); if (left === 0) { check(); done = true; } continue;
          }
          if (left > 0) { const d = buf.subarray(0, left); if (signed) hash.update(d); crc = crc32(d, crc); this.push(d); left -= d.length; buf = buf.subarray(d.length); if (left > 0) break; left = -2; }
          if (left === -2 || left === 0) { if (buf.length < 2) { left = 0; break; } if (buf[0] !== 13 || buf[1] !== 10) throw fail("bad chunk end"); buf = buf.subarray(2); check(); left = -1; }
        }
        cb();
      } catch (e) { cb(e as Error); }
    },
    flush(cb) {
      if (!done) return cb(new S3Error("IncompleteBody", "The request body terminated unexpectedly"));
      const m = /x-amz-checksum-crc32:\s*([A-Za-z0-9+/=]+)/i.exec(tail); if (m) { const b = Buffer.alloc(4); b.writeUInt32BE(crc >>> 0); if (b.toString("base64") !== m[1]) return cb(new S3Error("BadDigest", "The CRC32 you specified did not match what we received.")); }
      cb();
    },
  });
}
