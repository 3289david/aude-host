import { z } from "zod";
import { db, t, eq, count } from "@aude/db";
import { logActivity } from "@aude/core/activity";
import { route, requireUser, body, bad } from "@/lib/http";

/** 소셜 계정 연결 끊기. 로그인할 방법이 하나도 안 남으면 막는다 */
export const DELETE = route(async (req) => {
  const u = await requireUser();
  const { provider } = await body(req, z.object({ provider: z.enum(["discord", "github", "google", "kakao", "naver"]) }));
  const has = { discord: !!u.discordId, github: !!u.githubId, google: !!u.googleId, kakao: !!u.kakaoId, naver: !!u.naverId };
  const [pk] = await db.select({ n: count() }).from(t.passkeys).where(eq(t.passkeys.userId, u.id));
  const left = Object.entries(has).filter(([k, v]) => v && k !== provider).length + (u.passwordHash ? 1 : 0) + (pk?.n ?? 0);
  if (!left) throw bad("이 연결을 끊으면 로그인할 방법이 없어요. 먼저 비밀번호나 패스키를 만들어 주세요.");
  const set = { discord: { discordId: null, discordUsername: null }, github: { githubId: null, githubToken: null, githubLogin: null }, google: { googleId: null }, kakao: { kakaoId: null }, naver: { naverId: null } }[provider];
  await db.update(t.users).set(set).where(eq(t.users.id, u.id));
  await logActivity({ userId: u.id, action: "social.unlinked", meta: { provider } });
  return { ok: true };
});
