import { z } from "zod";
import { env } from "@aude/core/env";
import { hmacSha256Hex, safeEqual } from "@aude/core/security";
import { matchBankDeposit } from "@aude/core/billing";
import { route, HttpError } from "@/lib/http";

/**
 * 입금 통지 수신 (가상계좌/입금알림 중계 서비스 → 이 엔드포인트).
 * 헤더 X-Aude-Signature: hex(HMAC-SHA256(BANK_WEBHOOK_SECRET, rawBody))
 * 본문: { id, depositorName, amount, depositedAt }
 */
const S = z.object({ id: z.string().min(1), depositorName: z.string().min(1), amount: z.number().int().positive(), depositedAt: z.string() });

export const POST = route(async (req) => {
  const raw = await req.text();
  const sig = req.headers.get("x-aude-signature") ?? "";
  if (!safeEqual(sig, hmacSha256Hex(env("BANK_WEBHOOK_SECRET"), raw))) throw new HttpError(401, "bad signature");
  const b = S.parse(JSON.parse(raw));
  return matchBankDeposit({ externalId: b.id, depositorName: b.depositorName, amountKrw: b.amount, depositedAt: new Date(b.depositedAt), raw: b });
});
