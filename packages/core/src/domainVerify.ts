// 가진 도메인을 넣기 전에 정말 주인인지 확인한다.
// 네임서버 주소는 손님 모두에게 같아서, "네임서버가 우리 쪽을 가리킨다" 는 것만으로는 누가 주인인지 알 수 없다.
// 그래서 사람마다 다른 한 번만 쓰는 값으로 먼저 확인하고, 확인된 사람에게만 도메인을 만들어 준다.
import { randomBytes } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { createSocket } from "node:dgram";
import { db, t, eq, and, lt, count } from "@aude/db";
import { cf } from "./cloudflare";
import { domainUrl } from "./env";
import { button, escapeHtml, sendMail, small } from "./mail";
import { safeEqual, sha256 } from "./security";
import { workspaceTarget } from "./workspaces";
import { addZone, cleanDomain, type ZoneRow } from "./zones";

export type Claim = typeof t.domainClaims.$inferSelect;
export type Method = "txt" | "cname" | "ns";
const DAY = 86_400_000, CLAIM_DAYS = 7, EMAIL_MS = 3600_000;
/** 도메인 주인만 받을 수 있다고 보는 주소 (인증서 발급 기관이 쓰는 목록과 같다) */
export const OWNER_MAILS = ["admin", "administrator", "hostmaster", "postmaster", "webmaster"] as const;
const PUBLIC_MAIL = new Set(["gmail.com", "naver.com", "daum.net", "hanmail.net", "kakao.com", "nate.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "icloud.com", "me.com", "proton.me", "protonmail.com"]);
const apex = () => { try { const h = new URL(process.env.MARKETING_URL ?? "").hostname; return h.includes(".") ? h : "audest.kr"; } catch { return "audest.kr"; } };
export const cnameBase = () => process.env.VERIFY_CNAME_BASE || `verify.${apex()}`;
export const nsBase = () => process.env.VERIFY_NS_BASE || `ns-verify.${apex()}`;

// ───── DNS 조회 ─────
export type Lookup = { txt: (n: string) => Promise<string[]>; cname: (n: string) => Promise<string[]>; parentNs: (n: string) => Promise<string[]>; a: (n: string) => Promise<string[]> };
const clean = (s: string) => s.toLowerCase().replace(/\.$/, "");
const pub = new Resolver({ timeout: 4000, tries: 2 }); pub.setServers(["1.1.1.1", "8.8.8.8"]);

function encodeName(n: string) { return Buffer.concat([...n.split(".").map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l, "ascii")])), Buffer.from([0])]); }
function readName(b: Buffer, at: number): [string, number] {
  const out: string[] = []; let i = at, end = -1, hops = 0;
  for (;;) {
    const n = b[i]; if (n === undefined || ++hops > 64) throw new Error("bad dns");
    if ((n & 0xc0) === 0xc0) { if (end < 0) end = i + 2; i = ((n & 0x3f) << 8) | b[i + 1]!; continue; }
    if (!n) return [out.join(".").toLowerCase(), end < 0 ? i + 1 : end];
    out.push(b.toString("ascii", i + 1, i + 1 + n)); i += n + 1;
  }
}
/** 답에서 name 의 NS 만 뽑는다 (위임은 답이 아니라 authority 칸에 온다) */
export function parseNs(b: Buffer, id: number, name: string): string[] {
  if (b.length < 12 || b.readUInt16BE(0) !== id || !(b[2]! & 0x80)) throw new Error("bad dns");
  let i = 12; for (let q = b.readUInt16BE(4); q > 0; q--) i = readName(b, i)[1] + 4;
  const out: string[] = [];
  for (let n = b.readUInt16BE(6) + b.readUInt16BE(8); n > 0; n--) { const [owner, at] = readName(b, i), type = b.readUInt16BE(at), len = b.readUInt16BE(at + 8); if (type === 2 && owner === name) out.push(readName(b, at + 10)[0]); i = at + 10 + len; }
  return out;
}
const ask = (ip: string, name: string) => new Promise<string[]>((ok, no) => {
  const id = randomBytes(2).readUInt16BE(0), s = createSocket("udp4"), end = (f: () => void) => { clearTimeout(timer); s.close(); f(); }, timer = setTimeout(() => end(() => no(new Error("timeout"))), 3000);
  s.on("error", (e) => end(() => no(e)));
  // 물어본 서버가 보낸, 번호가 맞는 답만 받는다
  s.on("message", (m, r) => { if (r.address !== ip) return; try { const x = parseNs(m, id, name); end(() => ok(x)); } catch { /* 다른 답 */ } });
  const h = Buffer.alloc(12); h.writeUInt16BE(id, 0); h.writeUInt16BE(1, 4); s.send(Buffer.concat([h, encodeName(name), Buffer.from([0, 2, 0, 1])]), 53, ip);
});
/** 등록 기관(.com, .kr)에 적힌 네임서버. 도메인을 산 곳에서만 바꿀 수 있는 값이다 */
async function parentNs(name: string): Promise<string[]> {
  const labels = name.split(".");
  for (let i = 1; i < labels.length; i++) {
    const servers = await pub.resolveNs(labels.slice(i).join(".")).catch(() => [] as string[]); if (!servers.length) continue;
    for (const s of servers.slice(0, 4)) for (const ip of (await pub.resolve4(s).catch(() => [] as string[])).slice(0, 1)) { const r = await ask(ip, name).catch(() => null); if (r) return r.map(clean); }
    return [];
  }
  return [];
}
export const realLookup: Lookup = {
  txt: async (n) => (await pub.resolveTxt(n).catch(() => [] as string[][])).map((x) => x.join("")), cname: async (n) => (await pub.resolveCname(n).catch(() => [] as string[])).map(clean),
  parentNs, a: (n) => pub.resolve4(n).catch(() => [] as string[]),
};

// ───── 신청 ─────
const alive = (c: Claim) => c.expiresAt > new Date();
async function mine(user: { id: string }, id: string): Promise<Claim> {
  const c = await db.query.domainClaims.findFirst({ where: and(eq(t.domainClaims.id, id), eq(t.domainClaims.userId, user.id)) });
  if (!c) throw new Error("찾을 수 없어요."); if (!alive(c)) throw new Error("확인 시간이 지났어요. 도메인을 다시 넣어 주세요."); return c;
}
/** 이미 주인이 확인된 도메인인지. 확인되지 않은 것은 진짜 주인이 나타나면 비켜야 한다 */
const settled = (z: ZoneRow | undefined) => !!z && (z.purchased || !!z.verifiedAt);
const zoneNamed = (name: string) => db.query.dnsZones.findFirst({ where: eq(t.dnsZones.name, name) });
export async function startClaim(user: { id: string }, raw: string, workspaceId?: string | null): Promise<Claim> {
  const name = cleanDomain(raw); workspaceId = await workspaceTarget(workspaceId, user);
  const z = await zoneNamed(name); if (settled(z)) throw new Error(z!.ownerId === user.id ? "이미 넣은 도메인이에요." : "다른 계정에서 쓰고 있는 도메인이에요. 도메인의 주인이라면 고객지원에 알려 주세요.");
  await db.delete(t.domainClaims).where(lt(t.domainClaims.expiresAt, new Date()));
  const old = await db.query.domainClaims.findFirst({ where: and(eq(t.domainClaims.userId, user.id), eq(t.domainClaims.name, name)) });
  if (old) { const [c] = await db.update(t.domainClaims).set({ workspaceId: workspaceId ?? null }).where(eq(t.domainClaims.id, old.id)).returning(); return c!; }
  if ((await db.select({ n: count() }).from(t.domainClaims).where(eq(t.domainClaims.userId, user.id)))[0]!.n >= 20) throw new Error("확인을 기다리는 도메인이 너무 많아요. 먼저 끝내거나 지워 주세요.");
  // 이름(레코드)에도 쓰므로 소문자와 숫자만
  const [c] = await db.insert(t.domainClaims).values({ userId: user.id, workspaceId: workspaceId ?? null, name, token: randomBytes(16).toString("hex"), expiresAt: new Date(Date.now() + CLAIM_DAYS * DAY) }).returning(); return c!;
}
export const listClaims = async (userId: string) => (await db.query.domainClaims.findMany({ where: eq(t.domainClaims.userId, userId), orderBy: (x, { desc }) => desc(x.createdAt) })).filter(alive).map((c) => ({ id: c.id, name: c.name, workspaceId: c.workspaceId, expiresAt: c.expiresAt }));
export async function dropClaim(user: { id: string }, id: string) { await db.delete(t.domainClaims).where(and(eq(t.domainClaims.id, id), eq(t.domainClaims.userId, user.id))); }
const txtOf = (c: Claim) => ({ name: `_audest.${c.name}`, value: `audest-verify=${c.token}` });
const cnameOf = (c: Claim) => ({ name: `_${c.token.slice(0, 12)}.${c.name}`, value: `${c.token}.${cnameBase()}` });
const nsOf = (c: Claim) => `${c.token}.${nsBase()}`;
export async function claimView(user: { id: string }, id: string, look: Lookup = realLookup) {
  const c = await mine(user, id);
  // 1회용 네임서버는 주소가 실제로 있어야 도메인을 산 곳에서 받아 준다. 준비되지 않았으면 보여 주지 않는다
  return { id: c.id, name: c.name, expiresAt: c.expiresAt, txt: txtOf(c), cname: cnameOf(c), ns: (await look.a(nsOf(c))).length ? nsOf(c) : null, mails: OWNER_MAILS.map((m) => `${m}@${c.name}`), sentTo: c.emailHash && c.emailExpiresAt && c.emailExpiresAt > new Date() ? c.emailTo : null };
}

// ───── 확인 ─────
/** 값이 맞으면 도메인을 만들고, 이 신청은 다시 쓸 수 없게 지운다 */
export async function checkClaim(user: { id: string }, id: string, method: Method, look: Lookup = realLookup): Promise<ZoneRow | null> {
  const c = await mine(user, id);
  const ok = method === "txt" ? [...(await look.txt(txtOf(c).name)), ...(await look.txt(c.name))].some((v) => v.trim() === txtOf(c).value)
    : method === "cname" ? (await look.cname(cnameOf(c).name)).includes(cnameOf(c).value) : (await look.parentNs(c.name)).includes(nsOf(c));
  return ok ? finish(c) : null;
}
async function finish(c: Claim): Promise<ZoneRow> {
  const z = await zoneNamed(c.name);
  if (z && settled(z)) throw new Error("다른 계정에서 쓰고 있는 도메인이에요. 도메인의 주인이라면 고객지원에 알려 주세요.");
  // 한 번만 쓴다: 두 곳에서 동시에 눌러도 한쪽만 지나간다
  const [used] = await db.delete(t.domainClaims).where(eq(t.domainClaims.id, c.id)).returning(); if (!used) throw new Error("이미 확인을 마쳤어요.");
  try {
    if (z) {
      if (z.ownerId === c.userId) { const [row] = await db.update(t.dnsZones).set({ verifiedAt: new Date() }).where(eq(t.dnsZones.id, z.id)).returning(); return row!; }
      // 확인 없이 먼저 넣어 둔 사람의 것은 비운다
      if (z.cfZoneId) await cf("DELETE", `/zones/${z.cfZoneId}`).catch(() => undefined); await db.delete(t.dnsZones).where(eq(t.dnsZones.id, z.id));
    }
    return await addZone({ id: c.userId }, c.name, c.workspaceId);
  } catch (e) { await db.insert(t.domainClaims).values(used).onConflictDoNothing(); throw e; }
}

// ───── 이메일 ─────
const mask = (m: string) => m.replace(/^(.{2})[^@]*/, "$1***");
export async function mailClaim(user: { id: string; email: string }, id: string, to: string) {
  // 받을 주소는 직접 적는다. 그 도메인의 메일 주소만 된다 (누구나 메일함을 만들 수 있는 큰 메일 회사 도메인은 막는다)
  const c = await mine(user, id), addr = to.trim().toLowerCase();
  const local = addr.endsWith(`@${c.name}`) ? addr.slice(0, -(c.name.length + 1)) : "";
  if (!/^[a-z0-9._%+-]{1,64}$/.test(local)) throw new Error(`@${c.name} 로 끝나는 메일 주소를 적어 주세요.`);
  if (PUBLIC_MAIL.has(c.name)) throw new Error("이 도메인은 이메일로 확인할 수 없어요. 다른 방법을 써 주세요.");
  if (!(await pub.resolveMx(c.name).catch(() => [])).length) throw new Error("이 도메인은 메일을 받지 않아요. 다른 방법으로 확인해 주세요.");
  const token = randomBytes(32).toString("base64url");
  await db.update(t.domainClaims).set({ emailHash: sha256(token), emailTo: addr, emailExpiresAt: new Date(Date.now() + EMAIL_MS) }).where(eq(t.domainClaims.id, c.id));
  await sendMail(addr, `${c.name} 연결을 승인해 주세요`, `<p>${escapeHtml(mask(user.email))} 계정이 <b>${escapeHtml(c.name)}</b> 도메인을 Audest에 연결하려고 해요.</p><p>승인하면 이 계정이 도메인의 DNS를 관리할 수 있어요. 모르는 요청이면 이 메일을 무시해 주세요.</p>${button(domainUrl(`/domains/verify?c=${c.id}&t=${token}`), "요청 확인하기")}${small("이 버튼은 1시간 동안 한 번만 쓸 수 있어요.")}`, { art: "secure" });
  return { to: addr };
}
async function byMail(id: string, token: string): Promise<Claim> {
  const c = await db.query.domainClaims.findFirst({ where: eq(t.domainClaims.id, id) });
  if (!c || !alive(c) || !c.emailHash || !c.emailExpiresAt || c.emailExpiresAt < new Date() || !safeEqual(c.emailHash, sha256(token))) throw new Error("링크가 만료됐거나 이미 썼어요."); return c;
}
/** 링크를 열었을 때 보여 줄 것. 열기만 해서는 승인되지 않는다 (메일 검사 프로그램이 링크를 미리 연다) */
export async function mailClaimInfo(id: string, token: string) { const c = await byMail(id, token), u = await db.query.users.findFirst({ where: eq(t.users.id, c.userId), columns: { email: true } }); return { name: c.name, by: mask(u?.email ?? "") }; }
export async function approveByMail(id: string, token: string) { return { name: (await finish(await byMail(id, token))).name }; }
