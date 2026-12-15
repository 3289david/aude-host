// 내 도메인으로 메일 보내기: DKIM 키를 만들고 Cloudflare DNS 에 DKIM · SPF · DMARC 를 넣은 뒤, 우리 메일 서버로 서명해서 보낸다.
// 받기는 Cloudflare Email Routing 전달(zones.ts)로 한다 (예: hello@내도메인 → 내 Gmail).
import { generateKeyPairSync } from "node:crypto";
import { db, t, eq, desc, and, gt } from "@aude/db";
import { encrypt, decrypt } from "./security";
import { sendAsDomain } from "./mail";
import { cf } from "./cloudflare";
import { zoneAccess } from "./zones";

const SELECTOR = "audest";
type U = { id: string; role?: string };

export async function mailSendStatus(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user);
  const m = await db.query.mailDomains.findFirst({ where: eq(t.mailDomains.zoneId, zoneId) });
  const sent = await db.select({ id: t.mailSends.id, from: t.mailSends.fromAddr, to: t.mailSends.toAddr, subject: t.mailSends.subject, createdAt: t.mailSends.createdAt })
    .from(t.mailSends).where(eq(t.mailSends.zoneId, zoneId)).orderBy(desc(t.mailSends.createdAt)).limit(30);
  return { domain: z.name, ready: !!m?.sendEnabled, selector: m?.dkimSelector ?? null, sent };
}

/** DKIM 키 만들기 + DNS 넣기 (이미 있는 SPF · DMARC 는 건드리지 않는다) */
export async function setupSending(zoneId: string, user: U) {
  const z = await zoneAccess(zoneId, user, true);
  if (!z.cfZoneId || z.status !== "ACTIVE") throw new Error("도메인 연결(네임서버 변경)이 끝난 뒤에 켤 수 있어요.");
  let m = await db.query.mailDomains.findFirst({ where: eq(t.mailDomains.zoneId, zoneId) });
  if (!m) {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "der" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
    [m] = await db.insert(t.mailDomains).values({ zoneId, dkimSelector: SELECTOR, dkimPrivate: encrypt(privateKey), dkimPublic: Buffer.from(publicKey).toString("base64") }).returning();
  }
  const recs = await cf<{ id: string; type: string; name: string; content: string }[]>("GET", `/zones/${z.cfZoneId}/dns_records?type=TXT&per_page=200`);
  const has = (name: string, start: string) => recs.some((r) => r.name === name && r.content.replace(/^"|"$/g, "").startsWith(start));
  const dkimName = `${m!.dkimSelector}._domainkey.${z.name}`;
  if (!has(dkimName, "v=DKIM1")) await cf("POST", `/zones/${z.cfZoneId}/dns_records`, { type: "TXT", name: dkimName, content: `v=DKIM1; k=rsa; p=${m!.dkimPublic}`, ttl: 1, comment: "Audest 메일 보내기 (DKIM)" });
  const spf = process.env.MAIL_SPF ?? "a:mail.audest.kr";
  if (!has(z.name, "v=spf1")) await cf("POST", `/zones/${z.cfZoneId}/dns_records`, { type: "TXT", name: z.name, content: `v=spf1 ${spf} include:_spf.mx.cloudflare.net ~all`, ttl: 1, comment: "Audest 메일 (SPF)" });
  if (!has(`_dmarc.${z.name}`, "v=DMARC1")) await cf("POST", `/zones/${z.cfZoneId}/dns_records`, { type: "TXT", name: `_dmarc.${z.name}`, content: "v=DMARC1; p=none", ttl: 1, comment: "Audest 메일 (DMARC)" });
  await db.update(t.mailDomains).set({ sendEnabled: true }).where(eq(t.mailDomains.zoneId, zoneId));
}

export type Outgoing = { local: string; name?: string; to: string[]; cc?: string[]; subject: string; text: string; html?: string; replyTo?: string; inReplyTo?: string; references?: string; headers?: Record<string, string>; attachments?: { filename: string; contentType: string; content: Buffer }[] };
const ADDR = /^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/;
/** 실제로 보낸다 (받는 사람 한 명을 한 통으로 세어 사람마다 하루 200통). 권한은 부르는 쪽에서 확인한다 */
export async function deliver(z: { id: string; name: string }, userId: string, o: Outgoing): Promise<string> {
  const m = await db.query.mailDomains.findFirst({ where: eq(t.mailDomains.zoneId, z.id) });
  if (!m?.sendEnabled) throw new Error("먼저 메일 보내기를 켜 주세요.");
  const local = o.local.trim().toLowerCase(), all = [...o.to, ...(o.cc ?? [])];
  if (!/^[a-z0-9._+-]{1,64}$/.test(local)) throw new Error("보내는 주소 앞부분을 확인해 주세요.");
  if (!o.to.length || all.length > 20 || all.some((x) => !ADDR.test(x))) throw new Error("받는 사람 이메일을 확인해 주세요. (한 번에 20명까지)");
  const today = await db.select({ id: t.mailSends.id }).from(t.mailSends).where(and(eq(t.mailSends.userId, userId), gt(t.mailSends.createdAt, new Date(Date.now() - 86400_000)))).limit(200);
  if (today.length + all.length > 200) throw new Error("하루에 200통까지 보낼 수 있어요.");
  const addr = `${local}@${z.name}`, name = o.name?.replace(/["\r\n]/g, "").trim(), subject = o.subject.replace(/[\r\n]+/g, " ").slice(0, 200);
  const id = await sendAsDomain({ from: name ? `"${name}" <${addr}>` : addr, to: o.to, cc: o.cc?.length ? o.cc : undefined, subject, text: o.text, html: o.html, replyTo: o.replyTo, inReplyTo: o.inReplyTo, references: o.references, headers: o.headers, attachments: o.attachments, dkim: { domainName: z.name, keySelector: m.dkimSelector, privateKey: decrypt(m.dkimPrivate) } });
  await db.insert(t.mailSends).values(all.map((x) => ({ zoneId: z.id, userId, fromAddr: addr, toAddr: x, subject })));
  return id;
}

/** 도메인 화면에서 한 통 보내기. 받는 사람끼리 주소가 보이지 않게 따로 보낸다 */
export async function sendFromDomain(zoneId: string, user: U, input: { fromLocal: string; fromName?: string; to: string; subject: string; text: string; replyTo?: string }) {
  const z = await zoneAccess(zoneId, user, true), to = input.to.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
  if (!to.length || to.length > 20 || to.some((x) => !ADDR.test(x))) throw new Error("받는 사람 이메일을 확인해 주세요. (한 번에 20명까지)");
  for (const x of to) await deliver(z, user.id, { local: input.fromLocal, name: input.fromName, to: [x], subject: input.subject, text: input.text.slice(0, 50_000), replyTo: input.replyTo });
}
