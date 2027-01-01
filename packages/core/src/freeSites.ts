// 무료 웹호스팅: 정적 웹사이트(HTML · CSS · JS · 그림)를 올리면 무료 주소(이름.krl.kr)로 바로 열린다.
// - 사람마다 1개, 개인 저장소의 무료 용량(5GB) 안에서. 파일은 저장소의 site-이름 버킷에 둔다
// - 주소는 기본이 krl.kr. FREE_SITE_BASE 로 바꿀 수 있지만 우리 로그인 도메인(audest.kr)은 안 된다 (손님 파일이 로그인 쿠키를 읽지 못하게)
// - DNS 는 사이트마다 하나씩 만든다: 이름.krl.kr → 우리 웹 서버 (프록시를 켜서 https 가 바로 된다)
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { db, t, eq, and, isNull } from "@aude/db";
import { hostTaken, SUB_RE, RESERVED_SUBS } from "./hostnames";
import { ownDomains } from "./sites";
import { cf, baseFor, subdomainBases } from "./cloudflare";
import { tunnelTarget } from "./shieldEdge";
import * as S from "./s3/store";
import { logActivity } from "./activity";

export const FREE_SITES_PER_USER = 1;
/** 화면에서 바로 고칠 수 있는 글 파일 */
const TEXT = /\.(html?|css|js|mjs|json|txt|svg|xml|md|webmanifest)$/i, MAX_TEXT = 512 * 1024;
/** 로그인 · 결제 화면처럼 보이게 속이는 데 쓰기 쉬운 이름 */
const TRICKY = /^(audest|aude|login|signin|account|accounts|secure|security|support|help|pay|payment|bank|wallet|verify)(-|$)|-(login|signin|verify|support|pay)$/;

export const freeSiteBase = () => {
  const b = process.env.FREE_SITE_BASE?.trim().toLowerCase() || baseFor();
  return !b || ownDomains().some((o) => b === o || b.endsWith(`.${o}`)) ? null : b;
};

/** 고를 수 있는 도메인. 기본 도메인이 맨 앞 */
export const freeSiteBases = () => {
  const d = freeSiteBase(), own = ownDomains();
  return d ? [d, ...subdomainBases().filter((b) => b !== d && !own.some((o) => b === o || b.endsWith(`.${o}`)))] : [];
};

// ───── DNS ─────
type Rec = { id: string; type: string; name: string; content: string };
/** 사이트 주소가 따라갈 우리 웹 주소. 서버 IP 가 바뀌어도 고칠 것이 없다 */
function webTarget() {
  const own = (() => { try { return new URL(process.env.MARKETING_URL ?? "").hostname; } catch { return ""; } })();
  return tunnelTarget() ?? (own.includes(".") ? own : process.env.SITES_CNAME_TARGET || null);
}
/** 이름.krl.kr 을 우리 웹 서버로 잇는다. 돌려준 값은 지울 때 쓴다. 개발 중에는 진짜 DNS 를 건드리지 않는다 */
async function addDns(hostname: string, base: string): Promise<string | null> {
  if (process.env.NODE_ENV !== "production") return null;
  const target = webTarget();
  if (!target || !process.env.CF_API_TOKEN) throw new Error("사이트 주소를 만들지 못했어요. 고객지원에 알려 주세요.");
  const zone = (await cf<{ id: string }[]>("GET", `/zones?name=${encodeURIComponent(base)}`))[0]?.id;
  if (!zone) throw new Error("사이트 주소를 만들지 못했어요. 고객지원에 알려 주세요.");
  const old = (await cf<Rec[]>("GET", `/zones/${zone}/dns_records?name=${encodeURIComponent(hostname)}&per_page=100`)).filter((r) => ["A", "AAAA", "CNAME"].includes(r.type));
  // 닫은 사이트의 레코드가 남아 있으면 그대로 쓴다. 다른 곳을 가리키면 누가 쓰는 이름이다
  if (old.length === 1 && old[0]!.type === "CNAME" && old[0]!.content === target) return `${zone}/${old[0]!.id}`;
  if (old.length) throw new Error("이미 누가 쓰는 이름이에요. 다른 이름을 골라 주세요.");
  return `${zone}/${(await cf<Rec>("POST", `/zones/${zone}/dns_records`, { type: "CNAME", name: hostname, content: target, proxied: true, ttl: 1, comment: "Audest 웹호스팅 (자동)" })).id}`;
}
/** 사이트를 닫거나 저장소를 지울 때. 못 지워도 우리 서버로만 이어져서 위험하지 않고, 다음에 만들 때 다시 쓴다 */
export async function dropFreeDns(recordId: string | null) {
  const [zone, id] = recordId?.split("/") ?? [];
  if (zone && id) await cf("DELETE", `/zones/${zone}/dns_records/${id}`).catch((e) => console.error("[free-site]", (e as Error).message));
}

// ───── 사이트 ─────
export async function listFreeSites(userId: string) {
  const sites = await db.select({ id: t.bucketSites.id, hostname: t.bucketSites.hostname, spa: t.bucketSites.spa, bucket: t.storageBuckets.name, recordId: t.bucketSites.recordId, createdAt: t.bucketSites.createdAt })
    .from(t.bucketSites).innerJoin(t.storageBuckets, eq(t.storageBuckets.id, t.bucketSites.bucketId))
    .where(and(eq(t.bucketSites.free, true), eq(t.storageBuckets.userId, userId), isNull(t.storageBuckets.workspaceId)));
  return sites;
}
async function mine(userId: string, id: string) {
  const s = (await listFreeSites(userId)).find((x) => x.id === id);
  if (!s) throw new Error("사이트를 찾을 수 없어요.");
  return { site: s, bucket: await S.bucketBy(s.bucket, { userId, ws: null }) };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** 만들자마자 열리는 첫 화면. 손님이 index.html 을 올리면 바뀐다 */
const starter = (name: string) => `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(name)}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0b12; color: #fff; font-family: system-ui, sans-serif; text-align: center; }
    h1 { font-size: 40px; margin: 0 0 12px; }
    p { color: #a5a5b5; margin: 0; }
  </style>
</head>
<body>
  <main>
    <h1>${esc(name)}</h1>
    <p>여기에 내 소개를 적어 보세요.</p>
  </main>
</body>
</html>
`;

/** 이름만 받아 사이트를 만든다: 파일을 둘 버킷, 첫 화면, 주소까지 한 번에 */
export async function createFreeSite(userId: string, input: { name: string; base?: string; spa?: boolean }) {
  const bases = freeSiteBases(), base = input.base || bases[0];
  if (!base) throw new Error("지금은 사이트를 만들 수 없어요. 고객지원에 알려 주세요.");
  if (!bases.includes(base)) throw new Error("지원하지 않는 도메인이에요.");
  const name = input.name.trim().toLowerCase();
  if (!SUB_RE.test(name) || name.length < 3) throw new Error("이름은 영문 소문자, 숫자, -로 3~32자예요.");
  if (RESERVED_SUBS.has(name) || TRICKY.test(name)) throw new Error("쓸 수 없는 이름이에요. 다른 이름을 골라 주세요.");
  if ((await listFreeSites(userId)).length >= FREE_SITES_PER_USER) throw new Error(`무료 웹사이트는 ${FREE_SITES_PER_USER}개까지 만들 수 있어요.`);
  const hostname = `${name}.${base}`;
  if (await hostTaken(hostname)) throw new Error("이미 누가 쓰는 이름이에요. 다른 이름을 골라 주세요.");
  const sp: S.Space = { userId, ws: null };
  // 다른 사람이 같은 이름의 버킷을 쓰고 있으면 뒤에 숫자를 붙인다. 내가 전에 만든 것이면 파일째 다시 쓴다
  let bucket: S.Bucket | null = null;
  for (let i = 0; i < 5 && !bucket; i++) {
    const n = i ? `site-${name}-${Math.floor(1000 + Math.random() * 9000)}` : `site-${name}`;
    bucket = await S.createBucket(sp, n).catch(async (e) => {
      const code = (e as { code?: string }).code;
      if (code === "BucketAlreadyOwnedByYou") return S.bucketBy(n, sp);
      if (code === "BucketAlreadyExists") return null;
      throw e;
    });
  }
  if (!bucket) throw new Error("이미 누가 쓰는 이름이에요. 다른 이름을 골라 주세요.");
  const row = await db.transaction(async (tx) => {
    // 두 번 눌러도 한 개만 만들어지게 사람을 잠그고 다시 센다
    await tx.select({ id: t.users.id }).from(t.users).where(eq(t.users.id, userId)).for("update");
    const have = await tx.select({ id: t.bucketSites.id }).from(t.bucketSites).innerJoin(t.storageBuckets, eq(t.storageBuckets.id, t.bucketSites.bucketId)).where(and(eq(t.bucketSites.free, true), eq(t.storageBuckets.userId, userId)));
    if (have.length >= FREE_SITES_PER_USER) throw new Error(`무료 웹사이트는 ${FREE_SITES_PER_USER}개까지 만들 수 있어요.`);
    return (await tx.insert(t.bucketSites).values({ zoneId: null, free: true, bucketId: bucket.id, hostname, prefix: "", spa: !!input.spa }).onConflictDoNothing().returning())[0];
  });
  if (!row) throw new Error("이미 누가 쓰는 이름이에요. 다른 이름을 골라 주세요.");
  try {
    if (!(await S.list(bucket, { max: 1 })).files.length) await S.put(bucket, "index.html", Readable.from([Buffer.from(starter(name))]), { type: "text/html", meta: {}, headers: {} });
    const recordId = await addDns(hostname, base).catch((e: Error) => {
      if (!/^도메인 설정 오류|fetch failed/.test(e.message)) throw e;
      console.error("[free-site]", hostname, e.message); throw new Error("사이트 주소를 만들지 못했어요. 잠시 뒤에 다시 해 주세요.");
    });
    await db.update(t.bucketSites).set({ recordId }).where(eq(t.bucketSites.id, row.id));
  } catch (e) { await db.delete(t.bucketSites).where(eq(t.bucketSites.id, row.id)); throw e; }
  await logActivity({ userId, action: "site.free.create", meta: { hostname } });
  return { id: row.id, hostname, bucket: bucket.name };
}

export async function setFreeSiteSpa(userId: string, id: string, spa: boolean) {
  await mine(userId, id);
  await db.update(t.bucketSites).set({ spa }).where(eq(t.bucketSites.id, id));
}
export async function deleteFreeSite(userId: string, id: string) {
  const { site } = await mine(userId, id);
  await db.delete(t.bucketSites).where(eq(t.bucketSites.id, id));
  await dropFreeDns(site.recordId);
  await logActivity({ userId, action: "site.free.delete", meta: { hostname: site.hostname } });
}

// ───── 파일 ─────
/** 주소에 쓸 수 있게 다듬은 파일 이름. 위 폴더로 나가거나 빈 이름은 받지 않는다 */
function cleanKey(raw: string) {
  const parts = raw.replace(/\\/g, "/").split("/").filter((x) => x && x !== ".");
  if (!parts.length || parts.includes("..")) throw new Error("파일 이름을 확인해 주세요.");
  return S.checkKey(parts.join("/"));
}
export async function freeSiteFiles(userId: string, id: string) {
  const { bucket } = await mine(userId, id), l = await S.list(bucket, { max: 1000 });
  return { more: l.truncated, files: l.files.filter((f) => !f.key.endsWith("/")).map((f) => ({ key: f.key, size: f.size, createdAt: f.createdAt, text: TEXT.test(f.key) && f.size <= MAX_TEXT })) };
}
/** 브라우저가 저장소로 바로 올릴 주소들 (한 시간) */
export async function freeSiteUploadUrls(userId: string, id: string, keys: string[]) {
  const { bucket } = await mine(userId, id);
  return keys.map((k) => S.signUrl({ userId, ws: null }, "PUT", bucket.name, cleanKey(k), 3600));
}
export async function readFreeSiteFile(userId: string, id: string, key: string) {
  const { bucket } = await mine(userId, id), f = await S.head(bucket, key);
  if (!TEXT.test(f.key) || f.size > MAX_TEXT) throw new Error("이 파일은 여기서 고칠 수 없어요.");
  return f.size ? text(S.read(f.id)) : "";
}
export async function writeFreeSiteFile(userId: string, id: string, key: string, body: string) {
  const { bucket } = await mine(userId, id), k = cleanKey(key);
  if (!TEXT.test(k) || Buffer.byteLength(body) > MAX_TEXT) throw new Error("이 파일은 여기서 고칠 수 없어요.");
  await S.put(bucket, k, Readable.from([Buffer.from(body)]), { type: "application/octet-stream", meta: {}, headers: {} });
}
export async function removeFreeSiteFiles(userId: string, id: string, keys: string[]) { const { bucket } = await mine(userId, id); await S.remove(bucket, keys); }
/** 이 파일을 첫 화면(index.html)으로 */
export async function makeFreeSiteHome(userId: string, id: string, key: string) {
  const { bucket } = await mine(userId, id);
  if (!/^[^/]+\.html?$/i.test(key) || key === "index.html") throw new Error("첫 화면으로 쓸 수 없는 파일이에요.");
  await S.copy(await S.head(bucket, key), bucket, "index.html", null); await S.remove(bucket, [key]);
}
