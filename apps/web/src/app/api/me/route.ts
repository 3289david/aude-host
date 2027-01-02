import { socialOn } from "@/lib/social";
import { minecraftOn } from "@/lib/minecraftAuth";
import { inEnterprise } from "@aude/core/workspaces";
import { z } from "zod";
import { db, t, eq, and, ne, isNull, count } from "@aude/db";
import { hashPassword, verifyPassword } from "@aude/core/security";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";
import { currentSessionHash } from "@/lib/session";

/** 알림 종류. _dm 은 디스코드 DM, 나머지는 메일 */
const PREFS = ["expiry", "support", "events", "server", "marketing", "expiry_dm", "support_dm", "events_dm", "server_dm", "login_dm", "pay_dm"] as const;

export const GET = route(async () => {
  const u = await requireUser();
  const [unread] = await db.select({ n: count() }).from(t.userMessages).where(and(eq(t.userMessages.userId, u.id), isNull(t.userMessages.readAt)));
  return {
    id: u.id, email: u.email, name: u.name, role: u.role, locale: u.locale,
    emailVerified: !!u.emailVerifiedAt, phoneVerified: !!u.phoneVerifiedAt, totpEnabled: u.totpEnabled,
    discord: u.discordId ? { id: u.discordId, username: u.discordUsername } : null,
    github: u.githubLogin ? { login: u.githubLogin } : null,
    google: !!u.googleId, kakao: !!u.kakaoId, naver: !!u.naverId, social: { kakao: socialOn("kakao"), naver: socialOn("naver"), minecraft: minecraftOn() }, enterprise: await inEnterprise(u.id),
    points: u.points,
    avatar: u.avatar, oauthAvatars: u.oauthAvatars ?? {}, mcName: u.mcName, mcVerified: !!u.mcUuid,
    unreadMessages: unread?.n ?? 0, hasPassword: !!u.passwordHash, loginAlerts: u.loginAlerts, discordNotify: u.discordNotify, mailPrefs: Object.fromEntries(PREFS.map((k) => [k, k === "marketing" ? u.mailPrefs?.marketing === true : u.mailPrefs?.[k] !== false])),
  };
});

const Patch = z.object({
  name: z.string().min(2).max(30).optional(),
  locale: z.enum(["ko", "en"]).optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).max(200).optional(),
  // 직접 올린 사진(작은 data URL) · 소셜 계정 사진 · null(기본 글자)
  avatar: z.string().max(200_000).nullable().optional(),
  loginAlerts: z.boolean().optional(),
  mailPrefs: z.record(z.enum(PREFS), z.boolean()).optional(),
  discordNotify: z.boolean().optional(),
  mcName: z.string().regex(/^[A-Za-z0-9_]{3,16}$/, "마크 닉네임은 영문 · 숫자 · _ 로 3~16자예요.").nullable().optional(),
});

export const PATCH = route(async (req) => {
  const u = await requireUser();
  const b = await body(req, Patch);
  const set: Partial<typeof t.users.$inferInsert> = {};
  if (b.name) set.name = b.name.trim();
  if (b.locale) set.locale = b.locale;
  if (b.mcName !== undefined) { set.mcName = b.mcName; set.mcUuid = null; } // 직접 적은 이름은 확인된 계정이 아니다
  if (b.loginAlerts !== undefined) set.loginAlerts = b.loginAlerts;
  if (b.discordNotify !== undefined) set.discordNotify = b.discordNotify;
  if (b.mailPrefs) set.mailPrefs = { ...(u.mailPrefs ?? {}), ...b.mailPrefs };
  if (b.avatar !== undefined) {
    const own = b.avatar === null || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.avatar) || Object.values(u.oauthAvatars ?? {}).includes(b.avatar);
    if (!own) throw bad("이 사진은 쓸 수 없어요.");
    set.avatar = b.avatar;
  }
  if (b.newPassword) {
    await rateLimit(`pw-change:${u.id}`, 5, 900);
    if (u.passwordHash && !verifyPassword(b.currentPassword ?? "", u.passwordHash)) throw bad("현재 비밀번호가 올바르지 않아요.");
    set.passwordHash = hashPassword(b.newPassword);
  }
  if (Object.keys(set).length) await db.update(t.users).set(set).where(eq(t.users.id, u.id));
  // 비밀번호를 바꾸면 이 기기 빼고 모두 로그아웃 (누가 몰래 로그인해 있어도 쫓겨난다)
  if (b.newPassword) await db.delete(t.sessions).where(and(eq(t.sessions.userId, u.id), ne(t.sessions.tokenHash, (await currentSessionHash()) ?? "")));
  return { ok: true };
});
