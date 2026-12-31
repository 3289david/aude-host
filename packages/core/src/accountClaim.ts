// 이메일 주인이 확인되지 않은 계정을, 진짜 주인이 처음 들어올 때 넘겨받는다.
// 남의 이메일로 먼저 가입해 둔 사람이 계속 같이 쓰지 못하게, 그 사람이 넣어 둔 로그인 방법을 모두 지운다.
import { db, t, eq, and, isNull } from "@aude/db";
import { logActivity } from "./activity";

/** 이메일을 인증한 적이 없으면 로그인 방법을 비우고 인증된 것으로 바꾼다. 비웠으면 true */
export async function claimUnverified(userId: string): Promise<boolean> {
  const done = await db.transaction(async (tx) => {
    const [u] = await tx.update(t.users).set({
      emailVerifiedAt: new Date(), passwordHash: null, totpEnabled: false, totpSecret: null,
      googleId: null, githubId: null, kakaoId: null, naverId: null, discordId: null, discordUsername: null, githubToken: null, githubLogin: null,
    }).where(and(eq(t.users.id, userId), isNull(t.users.emailVerifiedAt))).returning({ id: t.users.id });
    if (!u) return false;
    await tx.delete(t.sessions).where(eq(t.sessions.userId, userId));
    await tx.delete(t.passkeys).where(eq(t.passkeys.userId, userId));
    await tx.delete(t.apiTokens).where(eq(t.apiTokens.userId, userId));
    return true;
  });
  if (done) await logActivity({ userId, action: "account.claimed" }).catch(() => undefined);
  return done;
}
