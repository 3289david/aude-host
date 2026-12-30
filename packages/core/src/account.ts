// 회원 탈퇴 · 내 정보 받기 (개인정보보호법: 열람 · 삭제 요구에 응한다)
// 탈퇴: 서버 · 사이트 · 로그인 수단 · 개인정보를 지운다. 결제 기록(주문 · 거래명세서)은 전자상거래법에 따라 5년 보관하므로
// 사용자 줄은 지우지 않고 이름 · 이메일 · 연결 계정을 알아볼 수 없게 바꾼다.
import { db, t, eq, and, ne, desc, inArray } from "@aude/db";
import { deleteServer } from "./provisioning";
import { deleteSite } from "./sites";
import { logActivity, systemLog } from "./activity";
import { notices } from "./notices";

/** 탈퇴 전에 보여 줄 것: 지워질 서버 수 · 사라질 포인트 */
export async function deletionPreview(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!u) throw new Error("계정을 찾을 수 없어요.");
  const servers = await db.select({ id: t.servers.id, name: t.servers.name, poolId: t.servers.poolId, expiresAt: t.servers.expiresAt })
    .from(t.servers).where(and(eq(t.servers.ownerId, userId), ne(t.servers.status, "DELETED")));
  const paidLeft = servers.filter((s) => s.poolId && s.expiresAt > new Date()).length;
  return { servers: servers.map((s) => s.name), paidActive: paidLeft, points: u.points };
}

export async function deleteAccount(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!u || u.deletedAt) throw new Error("계정을 찾을 수 없어요.");
  if (u.role === "ADMIN") throw new Error("관리자 계정은 탈퇴할 수 없어요. 먼저 관리자 권한을 다른 사람에게 넘겨 주세요.");
  const { email, name } = u;
  const [own] = await db.select({ name: t.workspaces.name }).from(t.workspaces).where(and(eq(t.workspaces.ownerId, userId), eq(t.workspaces.personal, false))).limit(1);
  if (own) throw new Error(`"${own.name}" 워크스페이스의 소유자예요. 다른 멤버에게 소유권을 넘긴 뒤 탈퇴해 주세요.`);

  // 1) 서버 · 사이트 · 터널
  const servers = await db.select({ id: t.servers.id }).from(t.servers).where(and(eq(t.servers.ownerId, userId), ne(t.servers.status, "DELETED")));
  // 서버 하나를 못 지워도(패널 연결 실패 등) 탈퇴는 끝까지 한다. 못 지운 서버는 관리자 알림으로 남겨 손으로 지운다
  const failed: string[] = [];
  for (const s of servers) await deleteServer(s.id, userId).catch(() => { failed.push(s.id); });
  if (failed.length) await systemLog("error", "account.delete", `탈퇴한 회원의 서버를 지우지 못했어요: ${failed.join(", ")}`, { userId }).catch(() => undefined);
  const sites = await db.select({ id: t.sites.id }).from(t.sites).where(eq(t.sites.userId, userId));
  for (const s of sites) await deleteSite(s.id, userId, false).catch(() => undefined);
  await db.delete(t.tunnels).where(eq(t.tunnels.userId, userId));
  await (await import("./s3/store")).deleteStorageOf(userId);
  await (await import("./mailbox")).deleteMailOf(userId);
  await db.update(t.resourcePools).set({ autoRenew: false, expiresAt: new Date() }).where(eq(t.resourcePools.ownerId, userId));

  // 2) 로그인 수단 · 공유 · 기록
  await db.delete(t.sessions).where(eq(t.sessions.userId, userId));
  await db.delete(t.apiTokens).where(eq(t.apiTokens.userId, userId));
  await db.delete(t.userCerts).where(eq(t.userCerts.userId, userId));
  await db.delete(t.userBackupCodes).where(eq(t.userBackupCodes.userId, userId));
  await db.delete(t.phoneLines).where(eq(t.phoneLines.userId, userId));
  await db.delete(t.identityConsents).where(eq(t.identityConsents.userId, userId));
  await db.delete(t.identityGrants).where(eq(t.identityGrants.userId, userId));
  await db.delete(t.workspaceMembers).where(eq(t.workspaceMembers.userId, userId));
  await db.delete(t.workspaces).where(and(eq(t.workspaces.ownerId, userId), eq(t.workspaces.personal, true)));
  await db.delete(t.passkeys).where(eq(t.passkeys.userId, userId));
  await db.delete(t.serverMembers).where(eq(t.serverMembers.userId, userId));
  await db.delete(t.poolMembers).where(eq(t.poolMembers.userId, userId));
  await db.delete(t.loginEvents).where(eq(t.loginEvents.userId, userId));
  await db.delete(t.reviews).where(eq(t.reviews.userId, userId));
  await db.delete(t.aiChats).where(eq(t.aiChats.userId, userId));
  await db.delete(t.userMessages).where(eq(t.userMessages.userId, userId));

  // 3) 개인정보를 알아볼 수 없게
  await db.update(t.users).set({
    email: `deleted-${userId}@deleted.invalid`, name: "탈퇴한 회원", passwordHash: null,
    totpSecret: null, totpEnabled: false, phoneVerifiedAt: null, phoneHash: null, ciHash: null, phoneEnc: null, adminNote: null,
    discordId: null, discordUsername: null, githubId: null, googleId: null, kakaoId: null, naverId: null, githubToken: null, githubLogin: null,
    avatar: null, oauthAvatars: null, mcName: null, mcUuid: null, refCode: null, points: 0, emailVerifiedAt: null,
    banned: true, banReason: "회원 탈퇴", deletedAt: new Date(),
  }).where(eq(t.users.id, userId));
  await logActivity({ userId, action: "account.deleted", meta: { servers: servers.length } });
  await notices.accountDeleted(email, name);
}

/** 내 정보 받기: 우리가 가진 내 정보 (비밀번호 · 비밀키 같은 값은 빼고) */
export async function exportAccount(userId: string) {
  const u = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!u) throw new Error("계정을 찾을 수 없어요.");
  const servers = await db.select().from(t.servers).where(eq(t.servers.ownerId, userId));
  const orders = await db.select().from(t.orders).where(eq(t.orders.userId, userId)).orderBy(desc(t.orders.createdAt));
  const points = await db.select().from(t.pointLogs).where(eq(t.pointLogs.userId, userId)).orderBy(desc(t.pointLogs.createdAt));
  const logins = await db.select({ ip: t.loginEvents.ip, userAgent: t.loginEvents.userAgent, createdAt: t.loginEvents.createdAt })
    .from(t.loginEvents).where(eq(t.loginEvents.userId, userId)).orderBy(desc(t.loginEvents.createdAt)).limit(200);
  const tickets = await db.select().from(t.supportTickets).where(eq(t.supportTickets.userId, userId));
  const messages = tickets.length ? await db.select({ ticketId: t.supportMessages.ticketId, body: t.supportMessages.body, isStaff: t.supportMessages.isStaff, createdAt: t.supportMessages.createdAt })
    .from(t.supportMessages).where(inArray(t.supportMessages.ticketId, tickets.map((x) => x.id))) : [];
  const review = await db.query.reviews.findFirst({ where: eq(t.reviews.userId, userId) });
  const passkeys = await db.select({ name: t.passkeys.name, createdAt: t.passkeys.createdAt, lastUsedAt: t.passkeys.lastUsedAt }).from(t.passkeys).where(eq(t.passkeys.userId, userId));
  return {
    exportedAt: new Date().toISOString(),
    account: {
      id: u.id, email: u.email, name: u.name, createdAt: u.createdAt, emailVerifiedAt: u.emailVerifiedAt, phoneVerifiedAt: u.phoneVerifiedAt,
      twoFactor: u.totpEnabled, discord: u.discordUsername, github: u.githubLogin, google: !!u.googleId, mcName: u.mcName,
      points: u.points, referralCode: u.refCode, locale: u.locale, loginAlerts: u.loginAlerts,
    },
    servers: servers.map((s) => ({ id: s.id, name: s.name, category: s.category, status: s.status, createdAt: s.createdAt, expiresAt: s.expiresAt })),
    orders: orders.map((o) => ({ id: o.id, type: o.type, status: o.status, method: o.method, amountKrw: o.amountKrw, discountKrw: o.discountKrw, createdAt: o.createdAt, paidAt: o.paidAt })),
    pointHistory: points.map((p) => ({ delta: p.delta, reason: p.reason, createdAt: p.createdAt })),
    logins,
    passkeys,
    support: tickets.map((tk) => ({ id: tk.id, subject: tk.subject, status: tk.status, createdAt: tk.createdAt, messages: messages.filter((m) => m.ticketId === tk.id) })),
    review: review ? { rating: review.rating, body: review.body, createdAt: review.createdAt } : null,
  };
}
