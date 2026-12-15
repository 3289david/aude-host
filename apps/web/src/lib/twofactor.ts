import "server-only";
import { randomInt } from "node:crypto";
import { db, t, eq, and, isNull } from "@aude/db";
import { verifyTotp, decrypt, sha256 } from "@aude/core/security";
import { rateLimit } from "./http";

const CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const norm = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** 인증 앱의 6자리 숫자나, 한 번만 쓰는 백업 코드 */
export async function checkSecond(user: { id: string; totpSecret: string | null }, code: string): Promise<boolean> {
  await rateLimit(`totp:${user.id}`, 5, 300);
  if (/^\d{6}$/.test(code.trim())) return !!user.totpSecret && verifyTotp(decrypt(user.totpSecret), code.trim());
  const c = norm(code);
  if (c.length !== 10) return false;
  const [hit] = await db.update(t.userBackupCodes).set({ usedAt: new Date() })
    .where(and(eq(t.userBackupCodes.userId, user.id), eq(t.userBackupCodes.codeHash, sha256(`${user.id}:${c}`)), isNull(t.userBackupCodes.usedAt))).returning();
  return !!hit;
}
/** 새 백업 코드 10개. 예전 것은 모두 못 쓰게 된다 */
export async function newBackupCodes(userId: string): Promise<string[]> {
  const codes = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => CHARS[randomInt(CHARS.length)]).join(""));
  await db.transaction(async (tx) => {
    await tx.delete(t.userBackupCodes).where(eq(t.userBackupCodes.userId, userId));
    await tx.insert(t.userBackupCodes).values(codes.map((c) => ({ userId, codeHash: sha256(`${userId}:${c}`) })));
  });
  return codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`);
}
