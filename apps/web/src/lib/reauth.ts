import "server-only";
import { verifyPassword } from "@aude/core/security";
import { bad, rateLimit } from "./http";
import { checkSecond } from "./twofactor";
import { currentSession } from "./session";

/** 중요한 일 전에 본인 확인: 2단계 인증 코드 > 비밀번호 > 15분 안에 로그인 */
export async function confirmIdentity(u: { id: string; totpEnabled: boolean; totpSecret: string | null; passwordHash: string | null }, secret: string | undefined) {
  await rateLimit(`reauth:${u.id}`, 10, 600);
  if (u.totpEnabled) { if (!(await checkSecond(u, secret ?? ""))) throw bad("코드가 맞지 않아요."); return; }
  if (u.passwordHash) { if (!verifyPassword(secret ?? "", u.passwordHash)) throw bad("비밀번호가 맞지 않아요."); return; }
  if (Date.now() - ((await currentSession())?.createdAt.getTime() ?? 0) > 15 * 60_000) throw bad("본인 확인을 위해 로그아웃한 뒤 다시 로그인하고 바로 해 주세요.");
}
