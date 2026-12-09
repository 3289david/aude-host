// 무료 도구: 이메일 주소 · 가동 감시 · 짧은 링크
// 모두 휴대폰 인증한 회원만, 한 사람당 개수 제한이 있다 (남용 방지).
import { Socket } from "node:net";
import { db, t, eq, and, count, desc, sql } from "@aude/db";
import { cf, subdomainBases, zoneFor } from "./cloudflare";
import { assertPublicHost, assertPublicWebUrl } from "./netGuard";
import { sendMail } from "./mail";

const num = (k: string, d: number) => Number(process.env[k] ?? d);
export const freeLimits = () => ({ emails: num("FREE_EMAIL_ALIASES", 1), monitors: num("FREE_MONITORS", 5), links: num("FREE_SHORT_LINKS", 10) });

async function requirePhone(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { phoneVerifiedAt: true } });
  if (!u?.phoneVerifiedAt) throw new Error("휴대폰 인증을 한 뒤에 쓸 수 있어요.");
}

const RESERVED = new Set(["admin", "administrator", "root", "postmaster", "hostmaster", "webmaster", "abuse", "security", "support", "help", "info", "noreply", "no-reply", "mail", "mailer-daemon", "billing", "aude", "audehost", "staff", "official", "team", "contact", "sales", "privacy", "legal"]);
const NAME_RE = /^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])?$/;

// ─────────────── 이메일 주소 ───────────────

function cfAccount() {
  const a = process.env.CF_ACCOUNT_ID;
  if (!a || !process.env.CF_API_TOKEN) throw new Error("무료 이메일 주소는 지금 준비 중이에요.");
  return a;
}

export async function listEmailAliases(userId: string) {
  return db.select({ id: t.emailAliases.id, address: sql<string>`${t.emailAliases.local} || '@' || ${t.emailAliases.base}`, destination: t.emailAliases.destination, status: t.emailAliases.status, createdAt: t.emailAliases.createdAt })
    .from(t.emailAliases).where(eq(t.emailAliases.userId, userId)).orderBy(desc(t.emailAliases.createdAt));
}

/** 받는 주소(내 메일)를 Cloudflare 에 등록. 처음이면 Cloudflare 가 확인 메일을 보낸다 */
async function ensureDestination(email: string): Promise<boolean> {
  const acct = cfAccount();
  try {
    const r = await cf<{ verified: string | null }>("POST", `/accounts/${acct}/email/routing/addresses`, { email });
    return !!r.verified;
  } catch {
    // 이미 등록된 주소: 목록에서 찾는다
    for (let page = 1; page <= 20; page++) {
      const list = await cf<{ email: string; verified: string | null }[]>("GET", `/accounts/${acct}/email/routing/addresses?per_page=50&page=${page}`);
      const hit = list.find((x) => x.email.toLowerCase() === email.toLowerCase());
      if (hit) return !!hit.verified;
      if (list.length < 50) break;
    }
    throw new Error("받는 메일 주소를 등록하지 못했어요. 잠시 뒤 다시 해 주세요.");
  }
}

async function createRule(local: string, base: string, dest: string) {
  const r = await cf<{ id?: string; tag?: string }>("POST", `/zones/${zoneFor(base)}/email/routing/rules`, {
    name: `aude ${local}@${base}`, enabled: true,
    matchers: [{ type: "literal", field: "to", value: `${local}@${base}` }],
    actions: [{ type: "forward", value: [dest] }],
  });
  return r.id ?? r.tag ?? null;
}

export async function createEmailAlias(userId: string, input: { local: string; base: string; destination: string }) {
  await requirePhone(userId);
  const local = input.local.trim().toLowerCase();
  const base = input.base.trim().toLowerCase();
  const destination = input.destination.trim().toLowerCase();
  if (!NAME_RE.test(local) || local.includes("..")) throw new Error("이름은 영어 소문자 · 숫자 · . _ - 로 3~30자예요.");
  if (RESERVED.has(local)) throw new Error("쓸 수 없는 이름이에요.");
  if (!subdomainBases().includes(base)) throw new Error("쓸 수 없는 도메인이에요.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination) || subdomainBases().some((b) => destination.endsWith(`@${b}`))) throw new Error("받을 메일 주소를 확인해 주세요.");
  const [n] = await db.select({ n: count() }).from(t.emailAliases).where(eq(t.emailAliases.userId, userId));
  if ((n?.n ?? 0) >= freeLimits().emails) throw new Error(`무료 이메일 주소는 ${freeLimits().emails}개까지예요.`);
  // 다른 사람의 서버 주소(이름.mine.pub)와 같은 이름은 그 주인만
  const sub = await db.select({ owner: t.servers.ownerId }).from(t.domains).innerJoin(t.servers, eq(t.servers.id, t.domains.serverId)).where(eq(t.domains.hostname, `${local}.${base}`)).limit(1);
  if (sub[0] && sub[0].owner !== userId) throw new Error("다른 사람이 쓰는 서버 주소와 같은 이름이에요.");
  if (await db.query.emailAliases.findFirst({ where: and(eq(t.emailAliases.local, local), eq(t.emailAliases.base, base)) })) throw new Error("이미 누가 쓰고 있는 주소예요.");
  const verified = await ensureDestination(destination);
  const [row] = await db.insert(t.emailAliases).values({ userId, local, base, destination, status: "PENDING" }).returning();
  if (verified) await activateAlias(row!.id);
  return { verified };
}

async function activateAlias(id: string) {
  const a = await db.query.emailAliases.findFirst({ where: eq(t.emailAliases.id, id) });
  if (!a || a.status === "ACTIVE") return;
  const ruleId = await createRule(a.local, a.base, a.destination);
  await db.update(t.emailAliases).set({ status: "ACTIVE", cfRuleId: ruleId }).where(eq(t.emailAliases.id, id));
}

/** 확인 메일을 눌렀는지 다시 본다 */
export async function refreshEmailAlias(userId: string, id: string) {
  const a = await db.query.emailAliases.findFirst({ where: and(eq(t.emailAliases.id, id), eq(t.emailAliases.userId, userId)) });
  if (!a) throw new Error("찾을 수 없어요.");
  if (a.status === "ACTIVE") return { active: true };
  if (await ensureDestination(a.destination)) { await activateAlias(a.id); return { active: true }; }
  return { active: false };
}

export async function deleteEmailAlias(userId: string, id: string) {
  const a = await db.query.emailAliases.findFirst({ where: and(eq(t.emailAliases.id, id), eq(t.emailAliases.userId, userId)) });
  if (!a) throw new Error("찾을 수 없어요.");
  if (a.cfRuleId) await cf("DELETE", `/zones/${zoneFor(a.base)}/email/routing/rules/${a.cfRuleId}`).catch((e) => console.error("[email] 규칙 삭제 실패", e));
  await db.delete(t.emailAliases).where(eq(t.emailAliases.id, a.id));
}

// ─────────────── 가동 감시 ───────────────

export type MonitorInput = { name: string; kind: "http" | "tcp"; target: string; discordWebhook?: string | null; emailAlert?: boolean };

async function cleanMonitor(input: MonitorInput) {
  const name = input.name.trim().slice(0, 40);
  if (!name) throw new Error("이름을 넣어 주세요.");
  let target = input.target.trim();
  if (input.kind === "http") {
    if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
    target = (await assertPublicWebUrl(target)).toString();
  } else {
    const m = target.match(/^([a-z0-9.-]+|\[[0-9a-f:]+\]|\d+\.\d+\.\d+\.\d+):(\d{1,5})$/i);
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) throw new Error("주소:포트 형식으로 넣어 주세요. (예: play.example.com:25565)");
    await assertPublicHost(m[1]!);
  }
  const hook = input.discordWebhook?.trim() || null;
  if (hook && !/^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(hook)) throw new Error("디스코드 웹훅 주소 형식이 아니에요.");
  return { name, kind: input.kind, target, discordWebhook: hook, emailAlert: input.emailAlert ?? true };
}

export async function listMonitors(userId: string) {
  return db.query.monitors.findMany({ where: eq(t.monitors.userId, userId), orderBy: [desc(t.monitors.createdAt)] });
}

export async function createMonitor(userId: string, input: MonitorInput) {
  await requirePhone(userId);
  const [n] = await db.select({ n: count() }).from(t.monitors).where(eq(t.monitors.userId, userId));
  if ((n?.n ?? 0) >= freeLimits().monitors) throw new Error(`가동 감시는 ${freeLimits().monitors}개까지예요.`);
  const v = await cleanMonitor(input);
  const [row] = await db.insert(t.monitors).values({ userId, ...v }).returning();
  void checkMonitor(row!).catch(() => undefined);
  return row!;
}

export async function updateMonitor(userId: string, id: string, input: Partial<MonitorInput> & { paused?: boolean }) {
  const m = await db.query.monitors.findFirst({ where: and(eq(t.monitors.id, id), eq(t.monitors.userId, userId)) });
  if (!m) throw new Error("찾을 수 없어요.");
  const v = await cleanMonitor({ name: input.name ?? m.name, kind: (input.kind ?? m.kind) as "http" | "tcp", target: input.target ?? m.target, discordWebhook: input.discordWebhook === undefined ? m.discordWebhook : input.discordWebhook, emailAlert: input.emailAlert ?? m.emailAlert });
  const reset = v.target !== m.target || v.kind !== m.kind;
  await db.update(t.monitors).set({ ...v, paused: input.paused ?? m.paused, ...(reset ? { state: "unknown", failCount: 0, daily: {} } : {}) }).where(eq(t.monitors.id, id));
}

export async function deleteMonitor(userId: string, id: string) {
  await db.delete(t.monitors).where(and(eq(t.monitors.id, id), eq(t.monitors.userId, userId)));
}

function tcpCheck(host: string, port: number, timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = new Socket(); const start = Date.now();
    s.setTimeout(timeoutMs, () => { s.destroy(); reject(new Error("응답 없음 (시간 초과)")); });
    s.once("error", (e) => { s.destroy(); reject(new Error(e.message.includes("ECONNREFUSED") ? "연결 거부" : "연결 실패")); });
    s.connect(port, host, () => { const ms = Date.now() - start; s.destroy(); resolve(ms); });
  });
}

async function probe(m: { kind: string; target: string }): Promise<number> {
  if (m.kind === "tcp") {
    const i = m.target.lastIndexOf(":");
    const host = m.target.slice(0, i).replace(/^\[|\]$/g, "");
    const [ip] = await assertPublicHost(host); // 매번 다시 확인 (DNS 가 내부 주소로 바뀌는 것 방지)
    return tcpCheck(ip!, Number(m.target.slice(i + 1)), 8000);
  }
  await assertPublicWebUrl(m.target);
  const start = Date.now();
  const res = await fetch(m.target, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { "User-Agent": "AudeHost-Monitor/1.0 (+https://aude.kr)" } });
  await res.body?.cancel().catch(() => undefined);
  if (res.status >= 500) throw new Error(`서버 오류 ${res.status}`);
  if (res.status >= 400 && res.status !== 401 && res.status !== 403) throw new Error(`응답 ${res.status}`);
  return Date.now() - start;
}

const kstDay = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

async function alert(m: typeof t.monitors.$inferSelect, down: boolean, detail: string) {
  const title = down ? `🔴 ${m.name} 가 응답하지 않아요` : `🟢 ${m.name} 가 다시 살아났어요`;
  const body = `${m.target}\n${detail}`;
  if (m.discordWebhook) {
    await fetch(m.discordWebhook, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ username: "Aude 가동 감시", embeds: [{ title, description: body, color: down ? 0xef4444 : 0x22c55e, footer: { text: "Aude Host 무료 가동 감시" } }] }) }).catch(() => undefined);
  }
  if (m.emailAlert) {
    const u = await db.query.users.findFirst({ where: eq(t.users.id, m.userId), columns: { email: true } });
    if (u) await sendMail(u.email, title, `<p><b>${title}</b></p><p>${m.target.replace(/</g, "&lt;")}<br>${detail.replace(/</g, "&lt;")}</p><p style="color:#888">Aude Host 무료 가동 감시</p>`).catch(() => undefined);
  }
}

/** 한 번 확인. 2번 연달아 실패하면 '다운', 한 번 성공하면 '업' */
export async function checkMonitor(m: typeof t.monitors.$inferSelect) {
  let ok = true, ms: number | null = null, err: string | null = null;
  try { ms = await probe(m); } catch (e) { ok = false; err = (e as Error).message.slice(0, 120); }
  const fail = ok ? 0 : m.failCount + 1;
  const next = ok ? "up" : fail >= 2 ? "down" : m.state;
  const day = kstDay();
  const daily = { ...m.daily };
  const [a = 0, b = 0] = daily[day] ?? [];
  daily[day] = [a + (ok ? 1 : 0), b + 1];
  for (const k of Object.keys(daily).sort().slice(0, -30)) delete daily[k];
  const changed = next !== m.state && m.state !== "unknown" && next !== "unknown";
  await db.update(t.monitors).set({ state: next, failCount: fail, lastLatencyMs: ms, lastError: err, lastCheckedAt: new Date(), daily, ...(next !== m.state ? { lastChangeAt: new Date() } : {}) }).where(eq(t.monitors.id, m.id));
  if (changed) await alert(m, next === "down", ok ? `응답 ${ms}ms` : err ?? "");
}

/** 워커: 1분마다 전체 확인 (동시에 20개씩) */
export async function checkAllMonitors() {
  const list = await db.query.monitors.findMany({ where: eq(t.monitors.paused, false) });
  for (let i = 0; i < list.length; i += 20) await Promise.all(list.slice(i, i + 20).map((m) => checkMonitor(m).catch(() => undefined)));
}

// ─────────────── 짧은 링크 ───────────────

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;

export async function listShortLinks(userId: string) {
  return db.query.shortLinks.findMany({ where: eq(t.shortLinks.userId, userId), orderBy: [desc(t.shortLinks.createdAt)] });
}

export async function createShortLink(userId: string, input: { slug: string; target: string }) {
  await requirePhone(userId);
  const slug = input.slug.trim().toLowerCase();
  if (!SLUG_RE.test(slug)) throw new Error("이름은 영어 소문자 · 숫자 · - 로 3~32자예요.");
  if (RESERVED.has(slug)) throw new Error("쓸 수 없는 이름이에요.");
  let target = input.target.trim();
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
  target = (await assertPublicWebUrl(target)).toString();
  const [n] = await db.select({ n: count() }).from(t.shortLinks).where(eq(t.shortLinks.userId, userId));
  if ((n?.n ?? 0) >= freeLimits().links) throw new Error(`짧은 링크는 ${freeLimits().links}개까지예요.`);
  if (await db.query.shortLinks.findFirst({ where: eq(t.shortLinks.slug, slug) })) throw new Error("이미 누가 쓰고 있는 이름이에요.");
  const [row] = await db.insert(t.shortLinks).values({ userId, slug, target }).returning();
  return row!;
}

export async function updateShortLink(userId: string, id: string, target: string) {
  let v = target.trim();
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  v = (await assertPublicWebUrl(v)).toString();
  await db.update(t.shortLinks).set({ target: v }).where(and(eq(t.shortLinks.id, id), eq(t.shortLinks.userId, userId)));
}

export async function deleteShortLink(userId: string, id: string) {
  await db.delete(t.shortLinks).where(and(eq(t.shortLinks.id, id), eq(t.shortLinks.userId, userId)));
}

/** /s/이름 → 원래 주소 (클릭 수 +1) */
export async function resolveShortLink(slug: string): Promise<string | null> {
  const [r] = await db.update(t.shortLinks).set({ clicks: sql`${t.shortLinks.clicks} + 1` })
    .where(and(eq(t.shortLinks.slug, slug.toLowerCase()), eq(t.shortLinks.disabled, false))).returning({ target: t.shortLinks.target });
  return r?.target ?? null;
}

/** 관리자: 최근 짧은 링크 · 막기 */
export async function adminShortLinks() {
  return db.select({ id: t.shortLinks.id, slug: t.shortLinks.slug, target: t.shortLinks.target, clicks: t.shortLinks.clicks, disabled: t.shortLinks.disabled, email: t.users.email, createdAt: t.shortLinks.createdAt })
    .from(t.shortLinks).innerJoin(t.users, eq(t.users.id, t.shortLinks.userId)).orderBy(desc(t.shortLinks.createdAt)).limit(200);
}
export async function setShortLinkDisabled(id: string, disabled: boolean) {
  await db.update(t.shortLinks).set({ disabled }).where(eq(t.shortLinks.id, id));
}
