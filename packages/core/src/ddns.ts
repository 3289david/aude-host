// 동적 DNS: 집 인터넷처럼 IP 가 가끔 바뀌는 곳을 손님 도메인의 이름 하나(home.example.com)로 늘 찾을 수 있게 한다.
// 이름마다 토큰을 하나 주고, 공유기 · 라즈베리파이 · 컴퓨터가 몇 분마다 주소 하나를 부르면 그 IP 로 A(IPv4) · AAAA(IPv6) 를 맞춘다.
//   curl "https://api.audest.kr/ddns/update?token=토큰"          부른 곳의 IP 로
//   curl "https://api.audest.kr/ddns/update?token=토큰&ip=1.2.3.4" 정한 IP 로
import { isIP } from "node:net";
import { db, t, eq, and } from "@aude/db";
import { cf } from "./cloudflare";
import { sha256, randomToken } from "./security";
import { zoneAccess } from "./zones";
import { audit } from "./workspaces";

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
export const DDNS_PER_ZONE = 10;
type U = { id: string; role?: string };

const isPublic4 = (ip: string) => isIP(ip) === 4 && !/^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|2[3-5]\d\.)/.test(ip);
const isPublic6 = (ip: string) => isIP(ip) === 6 && /^[23]/i.test(ip);

export async function listDdns(zoneId: string, user: U) {
  await zoneAccess(zoneId, user);
  const rows = await db.select().from(t.ddnsHosts).where(eq(t.ddnsHosts.zoneId, zoneId)).orderBy(t.ddnsHosts.createdAt);
  return rows.map(({ tokenHash: _t, recordA: _a, recordAaaa: _b, ...r }) => r);
}

/** 이름 만들기. 토큰은 지금 한 번만 돌려준다 */
export async function createDdns(zoneId: string, user: U, sub: string) {
  const z = await zoneAccess(zoneId, user, true);
  if (!z.cfZoneId || z.status !== "ACTIVE") throw new Error("도메인 연결이 끝난 뒤에 만들 수 있어요.");
  const name = sub.trim().toLowerCase().replace(/\.$/, "");
  const label = name.endsWith(`.${z.name}`) ? name.slice(0, -z.name.length - 1) : name;
  if (!label.split(".").every((x) => LABEL.test(x))) throw new Error("이름은 영문 소문자 · 숫자 · - 로 적어 주세요. 예: home");
  const hostname = `${label}.${z.name}`;
  const have = await db.select({ id: t.ddnsHosts.id, hostname: t.ddnsHosts.hostname }).from(t.ddnsHosts).where(eq(t.ddnsHosts.zoneId, zoneId));
  if (have.length >= DDNS_PER_ZONE) throw new Error(`동적 DNS 는 도메인마다 ${DDNS_PER_ZONE}개까지 만들 수 있어요.`);
  if (have.some((h) => h.hostname === hostname)) throw new Error("이미 만든 이름이에요.");
  // 같은 이름의 A · AAAA 가 이미 있으면 겹치지 않게 막는다
  const recs = await cf<{ id: string; type: string }[]>("GET", `/zones/${z.cfZoneId}/dns_records?name=${encodeURIComponent(hostname)}`);
  if (recs.some((r) => ["A", "AAAA", "CNAME"].includes(r.type))) throw new Error("이 이름에 이미 DNS 레코드가 있어요. DNS 탭에서 지우거나 다른 이름을 써 주세요.");
  const token = `ddns_${randomToken(24)}`;
  const [row] = await db.insert(t.ddnsHosts).values({ zoneId, hostname, tokenHash: sha256(token) }).returning();
  if (z.workspaceId) await audit(z.workspaceId, user.id, "zone.ddns_created", { target: hostname }).catch(() => undefined);
  return { id: row!.id, hostname, token };
}

/** 토큰을 새로 만든다 (예전 토큰은 바로 못 쓴다) */
export async function rotateDdns(zoneId: string, user: U, id: string) {
  await zoneAccess(zoneId, user, true);
  const token = `ddns_${randomToken(24)}`;
  // 이 도메인의 것만 바꾼다 (다른 도메인의 토큰을 못 바꾸게)
  const [row] = await db.update(t.ddnsHosts).set({ tokenHash: sha256(token) }).where(and(eq(t.ddnsHosts.id, id), eq(t.ddnsHosts.zoneId, zoneId))).returning();
  if (!row) throw new Error("찾을 수 없어요.");
  return { token };
}

export async function deleteDdns(zoneId: string, user: U, id: string) {
  const z = await zoneAccess(zoneId, user, true);
  const row = await db.query.ddnsHosts.findFirst({ where: eq(t.ddnsHosts.id, id) });
  if (!row || row.zoneId !== zoneId) return;
  for (const rid of [row.recordA, row.recordAaaa]) if (rid && z.cfZoneId) await cf("DELETE", `/zones/${z.cfZoneId}/dns_records/${rid}`).catch(() => undefined);
  await db.delete(t.ddnsHosts).where(eq(t.ddnsHosts.id, id));
}

/** 토큰으로 주소 맞추기. 바뀐 것이 없으면 DNS 를 건드리지 않는다 */
export async function updateDdns(token: string, ip: string): Promise<{ status: "good" | "nochg"; hostname: string; ip: string }> {
  if (!/^ddns_[A-Za-z0-9_-]{16,80}$/.test(token)) throw Object.assign(new Error("토큰이 맞지 않아요."), { status: 401 });
  const row = await db.query.ddnsHosts.findFirst({ where: eq(t.ddnsHosts.tokenHash, sha256(token)) });
  if (!row) throw Object.assign(new Error("토큰이 맞지 않아요."), { status: 401 });
  const v6 = isIP(ip) === 6;
  if (v6 ? !isPublic6(ip) : !isPublic4(ip)) throw new Error("공인 IP 만 넣을 수 있어요.");
  const z = await db.query.dnsZones.findFirst({ where: eq(t.dnsZones.id, row.zoneId) });
  if (!z?.cfZoneId || z.status !== "ACTIVE") throw new Error("도메인이 아직 준비되지 않았어요.");
  if (z.extras.protect) throw new Error("관리 잠금이 켜져 있어 바꿀 수 없어요.");
  const last = v6 ? row.lastIp6 : row.lastIp4, recId = v6 ? row.recordAaaa : row.recordA;
  if (last === ip && recId) { await db.update(t.ddnsHosts).set({ lastAt: new Date() }).where(eq(t.ddnsHosts.id, row.id)); return { status: "nochg", hostname: row.hostname, ip }; }
  const body = { type: v6 ? "AAAA" : "A", name: row.hostname, content: ip, ttl: 60, proxied: false, comment: "Audest 동적 DNS" };
  let id = recId;
  if (id) await cf("PUT", `/zones/${z.cfZoneId}/dns_records/${id}`, body).catch(() => { id = null; });
  if (!id) id = (await cf<{ id: string }>("POST", `/zones/${z.cfZoneId}/dns_records`, body)).id;
  await db.update(t.ddnsHosts).set(v6 ? { lastIp6: ip, recordAaaa: id, lastAt: new Date() } : { lastIp4: ip, recordA: id, lastAt: new Date() }).where(eq(t.ddnsHosts.id, row.id));
  return { status: "good", hostname: row.hostname, ip };
}
