// 친구 초대
// - 초대 링크: audest.kr/r/<코드> → 쿠키에 코드를 넣고 가입 페이지로
// - 가입하면 referredBy 를 기록 (JOINED)
// - 초대받은 회원이 휴대폰 인증을 하고 첫 서버를 만들면 둘 다 할인 쿠폰 (REWARDED)
// 포인트는 결제로만 늘어나는 규칙이라, 보상은 개인 할인 쿠폰으로 준다.
// 같은 사람이 계정을 여러 개 만드는 건 휴대폰 인증(번호 하나에 계정 하나)으로 막고, 한 달 지급 수에도 한도를 둔다.
import { randomBytes } from "node:crypto";
import { db, t, eq, and, ne, gte, count, desc, isNull, inArray } from "@aude/db";

export const REF_COOKIE = "aude_ref";

export type ReferralConfig = { percent: number; days: number; monthlyCap: number };
const DEFAULTS: ReferralConfig = { percent: 30, days: 90, monthlyCap: 10 };

/** 관리자 · 사이트 설정의 promo.referral 로 바꿀 수 있다 */
export async function referralConfig(): Promise<ReferralConfig> {
  const row = await db.query.siteSettings.findFirst({ where: eq(t.siteSettings.key, "promo.referral") }).catch(() => null);
  const v = (row?.value ?? {}) as Partial<ReferralConfig>;
  const n = (x: unknown, d: number, lo: number, hi: number) => (typeof x === "number" && x >= lo && x <= hi ? Math.round(x) : d);
  return { percent: n(v.percent, DEFAULTS.percent, 1, 100), days: n(v.days, DEFAULTS.days, 1, 365), monthlyCap: n(v.monthlyCap, DEFAULTS.monthlyCap, 0, 1000) };
}

const ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
function randomCode(len: number) {
  const b = randomBytes(len);
  return Array.from(b, (x) => ALPHA[x % ALPHA.length]).join("");
}

export function validRefCode(code: string | null | undefined): code is string {
  return !!code && /^[a-z0-9]{6,12}$/.test(code);
}

export async function refCodeOf(userId: string): Promise<string> {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { refCode: true } });
  if (u?.refCode) return u.refCode;
  for (let i = 0; i < 5; i++) {
    const code = randomCode(7);
    const [r] = await db.update(t.users).set({ refCode: code }).where(and(eq(t.users.id, userId), isNull(t.users.refCode))).returning({ c: t.users.refCode }).catch(() => []);
    if (r?.c) return r.c;
    const again = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { refCode: true } });
    if (again?.refCode) return again.refCode;
  }
  throw new Error("초대 코드를 만들지 못했어요.");
}

/** 방금 가입한 회원에게 초대한 사람을 붙인다 (가입 직후에만) */
export async function attachReferral(userId: string, code: string | null | undefined) {
  if (!validRefCode(code)) return;
  const inviter = await db.query.users.findFirst({ where: eq(t.users.refCode, code), columns: { id: true } });
  if (!inviter || inviter.id === userId) return;
  const me = await db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { referredBy: true, createdAt: true } });
  if (!me || me.referredBy || Date.now() - me.createdAt.getTime() > 3600_000) return;
  await db.update(t.users).set({ referredBy: inviter.id }).where(and(eq(t.users.id, userId), isNull(t.users.referredBy)));
  await db.insert(t.referrals).values({ inviterId: inviter.id, inviteeId: userId }).onConflictDoNothing();
}

async function personalCoupon(userId: string, cfg: ReferralConfig) {
  const code = `INV-${randomCode(8).toUpperCase()}`;
  await db.insert(t.coupons).values({
    code, percentOff: cfg.percent, maxUses: 1, perUser: 1, ownerUserId: userId,
    appliesTo: ["NEW_SERVER", "RENEWAL", "UPGRADE", "POOL", "POOL_RENEWAL", "POOL_UPGRADE"], expiresAt: new Date(Date.now() + cfg.days * 86400_000),
  });
  return code;
}

/** 초대받은 회원이 서버를 만들었을 때: 조건이 맞으면 둘 다 쿠폰. 실패해도 서버 생성은 막지 않는다. */
export async function settleReferral(inviteeId: string) {
  const ref = await db.query.referrals.findFirst({ where: and(eq(t.referrals.inviteeId, inviteeId), eq(t.referrals.status, "JOINED")) });
  if (!ref) return null;
  const [invitee, inviter] = await Promise.all([
    db.query.users.findFirst({ where: eq(t.users.id, inviteeId) }),
    db.query.users.findFirst({ where: eq(t.users.id, ref.inviterId) }),
  ]);
  if (!invitee?.phoneVerifiedAt || !inviter || inviter.banned || invitee.banned) return null;
  if (invitee.phoneHash && invitee.phoneHash === inviter.phoneHash) return null;
  // 이 번호로 예전에 다른 계정(탈퇴한 계정 포함)이 인증한 적이 있으면 새로 온 친구가 아니다
  if (invitee.phoneHash) {
    const [used] = await db.select({ id: t.phoneVerifications.id }).from(t.phoneVerifications)
      .where(and(eq(t.phoneVerifications.phoneHash, invitee.phoneHash), ne(t.phoneVerifications.userId, invitee.id))).limit(1);
    if (used) return null;
  }
  const cfg = await referralConfig();
  const [m] = await db.select({ n: count() }).from(t.referrals)
    .where(and(eq(t.referrals.inviterId, inviter.id), eq(t.referrals.status, "REWARDED"), gte(t.referrals.rewardedAt, new Date(Date.now() - 30 * 86400_000))));
  // 먼저 상태를 바꿔서 두 번 지급되지 않게
  const capped = (m?.n ?? 0) >= cfg.monthlyCap;
  const [claimed] = await db.update(t.referrals).set({ status: capped ? "CAPPED" : "REWARDED", rewardedAt: new Date() })
    .where(and(eq(t.referrals.id, ref.id), eq(t.referrals.status, "JOINED"))).returning({ id: t.referrals.id });
  if (!claimed) return null;
  // 한도에 걸려도 초대받은 친구는 쿠폰을 받는다
  const inviteeCoupon = await personalCoupon(invitee.id, cfg);
  const inviterCoupon = capped ? null : await personalCoupon(inviter.id, cfg);
  await db.update(t.referrals).set({ inviteeCoupon, inviterCoupon }).where(eq(t.referrals.id, ref.id));
  return { inviterCoupon, inviteeCoupon };
}

/** 대시보드 · 초대 페이지에 보여 줄 내 초대 현황 */
export async function myReferrals(userId: string) {
  const [code, cfg, rows, me] = await Promise.all([
    refCodeOf(userId), referralConfig(),
    db.select({ status: t.referrals.status, createdAt: t.referrals.createdAt, name: t.users.name })
      .from(t.referrals).innerJoin(t.users, eq(t.users.id, t.referrals.inviteeId))
      .where(eq(t.referrals.inviterId, userId)).orderBy(desc(t.referrals.createdAt)).limit(50),
    db.query.users.findFirst({ where: eq(t.users.id, userId), columns: { referredBy: true } }),
  ]);
  const coupons = await db.select({ code: t.coupons.code, percentOff: t.coupons.percentOff, expiresAt: t.coupons.expiresAt, usedCount: t.coupons.usedCount })
    .from(t.coupons).where(and(eq(t.coupons.ownerUserId, userId), inArray(t.coupons.code, await myRefCouponCodes(userId)))).orderBy(desc(t.coupons.createdAt));
  const mask = (n: string) => (n.length <= 1 ? "*" : n[0] + "*".repeat(Math.min(4, n.length - 1)));
  return {
    code, config: cfg, invitedBy: !!me?.referredBy,
    friends: rows.map((r) => ({ name: mask(r.name), status: r.status, createdAt: r.createdAt })),
    coupons: coupons.map((c) => ({ ...c, used: c.usedCount > 0 })),
  };
}

async function myRefCouponCodes(userId: string): Promise<string[]> {
  const rows = await db.select({ c: t.referrals.inviterCoupon }).from(t.referrals).where(eq(t.referrals.inviterId, userId));
  const mine = await db.query.referrals.findFirst({ where: eq(t.referrals.inviteeId, userId) });
  const codes = rows.map((r) => r.c).filter((x): x is string => !!x);
  if (mine?.inviteeCoupon) codes.push(mine.inviteeCoupon);
  return codes.length ? codes : ["-"];
}
