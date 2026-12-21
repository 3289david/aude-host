// 무료 웹호스팅: 정적 웹사이트(HTML · CSS · JS · 그림)를 저장소에 올리면 무료 주소(이름.FREE_SITE_BASE)로 열린다.
// - 사람마다 1개, 개인 저장소의 무료 용량(5GB) 안에서
// - FREE_SITE_BASE 는 우리 로그인 도메인(audest.kr)과 다른 도메인이어야 한다 (손님 파일이 로그인 쿠키를 읽지 못하게)
// - DNS 는 *.FREE_SITE_BASE 를 사이트 서버로 한 번만 걸어 둔다 (사이트마다 레코드를 만들지 않는다)
import { db, t, eq, and, isNull, count } from "@aude/db";
import { hostTaken, SUB_RE, RESERVED_SUBS } from "./hostnames";
import { ownDomains } from "./sites";
import { createBucket, bucketBy, type Space } from "./s3/store";
import { logActivity } from "./activity";

export const FREE_SITES_PER_USER = 1;
export const freeSiteBase = () => {
  const b = process.env.FREE_SITE_BASE?.trim().toLowerCase();
  if (!b || ownDomains().some((o) => b === o || b.endsWith(`.${o}`))) return null;
  return b;
};

export async function listFreeSites(userId: string) {
  return db.select({ id: t.bucketSites.id, hostname: t.bucketSites.hostname, spa: t.bucketSites.spa, bucket: t.storageBuckets.name, createdAt: t.bucketSites.createdAt })
    .from(t.bucketSites).innerJoin(t.storageBuckets, eq(t.storageBuckets.id, t.bucketSites.bucketId))
    .where(and(eq(t.bucketSites.free, true), eq(t.storageBuckets.userId, userId), isNull(t.storageBuckets.workspaceId)));
}

/** 이름만 받아 사이트를 만든다: 파일을 둘 버킷(site-이름)도 같이 만든다 */
export async function createFreeSite(userId: string, input: { name: string; spa?: boolean }) {
  const base = freeSiteBase();
  if (!base) throw new Error("무료 웹호스팅은 아직 준비 중이에요.");
  const name = input.name.trim().toLowerCase();
  if (!SUB_RE.test(name) || RESERVED_SUBS.has(name)) throw new Error("이름은 영문 소문자 · 숫자 · - 로 3~32자예요.");
  const mine = await listFreeSites(userId);
  if (mine.length >= FREE_SITES_PER_USER) throw new Error(`무료 웹사이트는 ${FREE_SITES_PER_USER}개까지 만들 수 있어요.`);
  const hostname = `${name}.${base}`;
  if (await hostTaken(hostname)) throw new Error("이미 누가 쓰는 이름이에요. 다른 이름을 골라 주세요.");
  const sp: Space = { userId, ws: null };
  const bucket = await createBucket(sp, `site-${name}`).catch(async (e) => {
    // 예전에 만든 같은 이름 버킷이 내 것이면 그대로 쓴다
    const b = await bucketBy(`site-${name}`, sp).catch(() => null);
    if (b) return b;
    throw e;
  });
  const [n] = await db.select({ n: count() }).from(t.bucketSites).where(eq(t.bucketSites.hostname, hostname));
  if (n!.n) throw new Error("이미 누가 쓰는 이름이에요.");
  const [row] = await db.insert(t.bucketSites).values({ zoneId: null, free: true, bucketId: bucket.id, hostname, prefix: "", spa: !!input.spa }).returning();
  await logActivity({ userId, action: "site.free.create", meta: { hostname } });
  return { id: row!.id, hostname, bucket: bucket.name };
}

export async function deleteFreeSite(userId: string, id: string) {
  const s = (await listFreeSites(userId)).find((x) => x.id === id);
  if (!s) throw new Error("사이트를 찾을 수 없어요.");
  await db.delete(t.bucketSites).where(eq(t.bucketSites.id, id));
  await logActivity({ userId, action: "site.free.delete", meta: { hostname: s.hostname } });
}
