// 웹사이트(정적) 호스팅: zip 업로드 → 디스크 저장 → Host 헤더로 서빙
import { promises as fs } from "node:fs";
import path from "node:path";
import { resolveCname, resolve4 } from "node:dns/promises";
import { unzipSync } from "fflate";
import { db, t, eq, and, count } from "@aude/db";
import { subdomainBases } from "./cloudflare";
import { hostTaken, splitSubdomain, RESERVED_SUBS, SUB_RE, HOST_RE } from "./hostnames";

export { hostTaken } from "./hostnames";
export type SiteRow = typeof t.sites.$inferSelect;
export type SiteDomainRow = typeof t.siteDomains.$inferSelect;

const num = (k: string, d: number) => Number(process.env[k] ?? d);
export const siteLimits = () => ({ maxSites: num("MAX_SITES", 3), maxZipMb: num("SITE_MAX_ZIP_MB", 50), maxUnzippedMb: num("SITE_MAX_MB", 200), maxFiles: num("SITE_MAX_FILES", 5000) });
export const sitesDir = () => path.resolve(process.env.SITES_DIR ?? "data/sites");
const dirOf = (siteId: string) => path.join(sitesDir(), siteId);

export function siteDnsTarget() {
  return { cname: process.env.SITES_CNAME_TARGET ?? null, ip: (process.env.SITES_IP ?? "").split(",").map((x) => x.trim()).filter(Boolean) };
}

async function owned(siteId: string, userId: string, isAdmin = false): Promise<SiteRow> {
  const s = await db.query.sites.findFirst({ where: eq(t.sites.id, siteId) });
  if (!s || (s.userId !== userId && !isAdmin)) throw new Error("사이트를 찾을 수 없습니다.");
  return s;
}

export async function listSites(userId: string) {
  return db.query.sites.findMany({ where: eq(t.sites.userId, userId), with: { domains: true }, orderBy: (x, { desc }) => desc(x.createdAt) });
}

export async function createSite(userId: string, isAdmin: boolean, name: string) {
  name = name.trim();
  if (name.length < 2 || name.length > 40) throw new Error("이름은 2~40자입니다.");
  const [n] = await db.select({ n: count() }).from(t.sites).where(eq(t.sites.userId, userId));
  if (!isAdmin && (n?.n ?? 0) >= siteLimits().maxSites) throw new Error(`사이트는 ${siteLimits().maxSites}개까지 만들 수 있습니다.`);
  const [s] = await db.insert(t.sites).values({ userId, name }).returning();
  await fs.mkdir(dirOf(s!.id), { recursive: true });
  return s!;
}

export async function updateSite(siteId: string, userId: string, isAdmin: boolean, patch: { spa?: boolean; name?: string }) {
  await owned(siteId, userId, isAdmin);
  const [s] = await db.update(t.sites).set(patch).where(eq(t.sites.id, siteId)).returning();
  return s!;
}

export async function deleteSite(siteId: string, userId: string, isAdmin: boolean) {
  await owned(siteId, userId, isAdmin);
  await db.delete(t.sites).where(eq(t.sites.id, siteId));
  await fs.rm(dirOf(siteId), { recursive: true, force: true });
}

/** 서브도메인(name + base) 연결. 이미 쓰는 이름이면 오류 */
export async function addSubdomain(siteId: string, userId: string, isAdmin: boolean, input: string, base?: string) {
  await owned(siteId, userId, isAdmin);
  const { sub, base: b } = splitSubdomain(input, base);
  if (!SUB_RE.test(sub) || RESERVED_SUBS.has(sub)) throw new Error("사용할 수 없는 이름입니다.");
  const hostname = `${sub}.${b}`;
  if (await hostTaken(hostname)) throw new Error("이미 사용 중인 이름입니다.");
  const [d] = await db.insert(t.siteDomains).values({ siteId, type: "SUBDOMAIN", hostname, verified: true }).returning();
  return d!;
}

export async function addCustomDomain(siteId: string, userId: string, isAdmin: boolean, input: string) {
  await owned(siteId, userId, isAdmin);
  const hostname = input.toLowerCase().trim().replace(/\.$/, "");
  if (!HOST_RE.test(hostname)) throw new Error("올바른 도메인이 아닙니다.");
  if (subdomainBases().some((b) => hostname === b || hostname.endsWith(`.${b}`))) throw new Error("서브도메인으로 추가하세요.");
  if (await hostTaken(hostname)) throw new Error("이미 등록된 도메인입니다.");
  const [d] = await db.insert(t.siteDomains).values({ siteId, type: "CUSTOM", hostname, verified: false }).returning();
  return d!;
}

/** 커스텀 도메인 DNS 확인: CNAME 이 SITES_CNAME_TARGET 이거나 A 레코드가 SITES_IP 에 있으면 통과 */
export async function verifyDomain(domainId: string, userId: string, isAdmin: boolean) {
  const d = await db.query.siteDomains.findFirst({ where: eq(t.siteDomains.id, domainId) });
  if (!d) throw new Error("도메인을 찾을 수 없습니다.");
  await owned(d.siteId, userId, isAdmin);
  if (d.type === "SUBDOMAIN") return d;
  const target = siteDnsTarget();
  if (!target.cname && target.ip.length === 0) throw new Error("서버에 SITES_CNAME_TARGET 또는 SITES_IP 가 설정되지 않았습니다.");
  let ok = false;
  if (target.cname) ok = (await resolveCname(d.hostname).catch(() => [] as string[])).some((c) => c.replace(/\.$/, "").toLowerCase() === target.cname!.toLowerCase());
  if (!ok && target.ip.length) ok = (await resolve4(d.hostname).catch(() => [] as string[])).some((a) => target.ip.includes(a));
  if (!ok) throw new Error("DNS 레코드가 아직 확인되지 않습니다.");
  const [u] = await db.update(t.siteDomains).set({ verified: true }).where(eq(t.siteDomains.id, d.id)).returning();
  return u!;
}

export async function removeDomain(domainId: string, userId: string, isAdmin: boolean) {
  const d = await db.query.siteDomains.findFirst({ where: eq(t.siteDomains.id, domainId) });
  if (!d) return;
  await owned(d.siteId, userId, isAdmin);
  await db.delete(t.siteDomains).where(eq(t.siteDomains.id, d.id));
}

/** zip 풀어서 사이트 폴더 교체 */
export async function deploySite(siteId: string, userId: string, isAdmin: boolean, zip: Uint8Array) {
  await owned(siteId, userId, isAdmin);
  const lim = siteLimits();
  if (zip.byteLength > lim.maxZipMb * 1048576) throw new Error(`zip 은 ${lim.maxZipMb}MB 이하여야 합니다.`);
  let total = 0, n = 0;
  const raw = unzipSync(zip, {
    filter: (f) => {
      if (f.name.endsWith("/")) return false;
      total += f.originalSize;
      if (++n > lim.maxFiles) throw new Error(`파일은 ${lim.maxFiles}개 이하여야 합니다.`);
      if (total > lim.maxUnzippedMb * 1048576) throw new Error(`압축을 풀면 ${lim.maxUnzippedMb}MB 이하여야 합니다.`);
      return true;
    },
  });
  const files = Object.entries(raw)
    .map(([name, data]) => [name.replace(/\\/g, "/").replace(/^\/+/, ""), data] as const)
    .filter(([name]) => !name.startsWith("__MACOSX/") && !name.endsWith(".DS_Store"));
  for (const [name] of files) if (name.split("/").some((p) => p === ".." || p === "")) throw new Error("zip 안에 잘못된 경로가 있습니다.");
  if (files.length === 0) throw new Error("zip 이 비어 있습니다.");
  // 폴더 하나에 전부 들어 있으면 그 폴더를 루트로
  const tops = new Set(files.map(([n]) => n.split("/")[0]));
  const strip = tops.size === 1 && files.every(([n]) => n.includes("/")) ? `${[...tops][0]}/` : "";
  const out = files.map(([n, d]) => [n.slice(strip.length), d] as const);
  if (!out.some(([n]) => n === "index.html")) throw new Error("루트에 index.html 이 필요합니다.");

  const dir = dirOf(siteId);
  const tmp = `${dir}.new-${Date.now()}`;
  await fs.mkdir(tmp, { recursive: true });
  try {
    for (const [name, data] of out) {
      const dest = path.join(tmp, name);
      if (!dest.startsWith(tmp + path.sep)) throw new Error("zip 안에 잘못된 경로가 있습니다.");
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, data);
    }
    await fs.rm(dir, { recursive: true, force: true });
    await fs.rename(tmp, dir);
  } catch (e) {
    await fs.rm(tmp, { recursive: true, force: true });
    throw e;
  }
  const size = out.reduce((a, [, d]) => a + d.byteLength, 0);
  const [s] = await db.update(t.sites).set({ fileCount: out.length, sizeBytes: size, deployedAt: new Date() }).where(eq(t.sites.id, siteId)).returning();
  return s!;
}

// ───────── 서빙 ─────────
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8", map: "application/json", txt: "text/plain; charset=utf-8", xml: "application/xml", svg: "image/svg+xml", webmanifest: "application/manifest+json",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav",
  pdf: "application/pdf", wasm: "application/wasm", zip: "application/zip",
};
export const contentType = (file: string) => TYPES[path.extname(file).slice(1).toLowerCase()] ?? "application/octet-stream";

export async function siteForHost(host: string) {
  const d = await db.query.siteDomains.findFirst({ where: and(eq(t.siteDomains.hostname, host), eq(t.siteDomains.verified, true)), with: { site: true } });
  return d?.site ?? null;
}

async function isFile(p: string) {
  try { return (await fs.stat(p)).isFile(); } catch { return false; }
}

/** URL 경로를 실제 파일로. 없으면 null */
export async function resolveSiteFile(site: SiteRow, urlPath: string): Promise<{ file: string; status: number } | null> {
  let rel: string;
  try { rel = decodeURIComponent(urlPath); } catch { return null; }
  if (rel.includes("\0")) return null;
  rel = path.posix.normalize("/" + rel).slice(1);
  if (rel.startsWith("..")) return null;
  const root = dirOf(site.id);
  const at = (r: string) => path.join(root, r);
  const tries = rel === "" || rel.endsWith("/") ? [rel + "index.html"] : [rel, rel + ".html", rel + "/index.html"];
  for (const r of tries) if (at(r).startsWith(root + path.sep) && (await isFile(at(r)))) return { file: at(r), status: 200 };
  if (site.spa && !path.extname(rel)) return { file: at("index.html"), status: 200 };
  if (await isFile(at("404.html"))) return { file: at("404.html"), status: 404 };
  return null;
}
