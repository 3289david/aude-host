import { db, t, eq, and, count, isNotNull, inArray } from "@aude/db";
import { autoBase } from "@aude/core/domains";
import { route, requireUser } from "@/lib/http";

/** 대시보드: 쓸 수 있는 기능과 지금 쓰고 있는지 */
export const GET = route(async () => {
  const u = await requireUser();
  const n = async (q: Promise<{ n: number }[]>) => Number((await q.catch(() => [{ n: 0 }]))[0]?.n ?? 0);
  const mine = db.select({ id: t.servers.id }).from(t.servers).where(eq(t.servers.ownerId, u.id));
  const zones = db.select({ id: t.dnsZones.id }).from(t.dnsZones).where(eq(t.dnsZones.ownerId, u.id));
  const [servers, ip6, lines, buckets, domains, ddns, tokens, subs] = await Promise.all([
    n(db.select({ n: count() }).from(t.servers).where(and(eq(t.servers.ownerId, u.id), eq(t.servers.status, "ACTIVE")))),
    n(db.select({ n: count() }).from(t.ip6Addresses).where(inArray(t.ip6Addresses.serverId, mine))),
    n(db.select({ n: count() }).from(t.phoneLines).where(and(eq(t.phoneLines.userId, u.id), isNotNull(t.phoneLines.verifiedAt)))),
    n(db.select({ n: count() }).from(t.storageBuckets).where(eq(t.storageBuckets.userId, u.id))),
    n(db.select({ n: count() }).from(t.dnsZones).where(eq(t.dnsZones.ownerId, u.id))),
    n(db.select({ n: count() }).from(t.ddnsHosts).where(inArray(t.ddnsHosts.zoneId, zones))),
    n(db.select({ n: count() }).from(t.apiTokens).where(eq(t.apiTokens.userId, u.id))),
    n(db.select({ n: count() }).from(t.domains).where(and(eq(t.domains.type, "SUBDOMAIN"), inArray(t.domains.serverId, mine)))),
  ]);
  const cf = !!process.env.CF_API_TOKEN;
  // state: on(쓰는 중) · ready(바로 쓸 수 있음) · soon(아직 준비 중)
  const f = (id: string, state: "on" | "ready" | "soon", value: string) => ({ id, state, value });
  return {
    features: [
      f("shield", servers ? "on" : "ready", servers ? `서버 ${servers}개 보호 중` : "서버를 만들면 자동으로 켜져요"),
      f("address", !autoBase() || !cf ? "soon" : subs ? "on" : "ready", subs ? `주소 ${subs}개` : "서버를 만들면 자동으로 생겨요"),
      f("ipv6", ip6 ? "on" : "ready", ip6 ? `주소 ${ip6}개` : "서버마다 10개까지 무료"),
      f("phone", lines ? "on" : "ready", lines ? `번호 ${lines}개 등록` : "번호를 등록하면 바로 써요"),
      f("storage", buckets ? "on" : "ready", buckets ? `버킷 ${buckets}개` : "5GB 무료"),
      f("domains", domains ? "on" : "ready", domains ? `도메인 ${domains}개` : "사거나 가진 도메인 연결"),
      f("ddns", !cf ? "soon" : ddns ? "on" : domains ? "ready" : "ready", ddns ? `이름 ${ddns}개` : "집 서버에 내 도메인 붙이기"),
      f("discord", u.discordId ? "on" : "ready", u.discordId ? "연결됨" : "디스코드에서 서버 관리"),
      f("api", tokens ? "on" : "ready", tokens ? `토큰 ${tokens}개` : "내 프로그램에서 서버 관리"),
    ],
  };
});
