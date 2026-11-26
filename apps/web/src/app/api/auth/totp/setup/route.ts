import QRCode from "qrcode";
import { db, t, eq } from "@aude/db";
import { generateTotpSecret, totpUri, encrypt } from "@aude/core/security";
import { route, requireUser, bad } from "@/lib/http";

export const POST = route(async () => {
  const u = await requireUser();
  if (u.totpEnabled) throw bad("이미 2단계 인증이 켜져 있습니다.");
  const secret = generateTotpSecret();
  await db.update(t.users).set({ totpSecret: encrypt(secret) }).where(eq(t.users.id, u.id));
  const uri = totpUri(secret, u.email);
  return { secret, qr: await QRCode.toDataURL(uri) };
});
