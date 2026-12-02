import { buyTunnelPro } from "@aude/core/tunnels";
import { InsufficientPoints } from "@aude/core/points";
import { route, requireVerifiedUser, bad, rateLimit } from "@/lib/http";

/** 프로 30일 (포인트 결제) */
export const POST = route(async () => {
  const u = await requireVerifiedUser();
  await rateLimit(`tunnel:pro:${u.id}`, 5, 600);
  try { return { until: await buyTunnelPro(u.id) }; }
  catch (e) { if (e instanceof InsufficientPoints) throw bad("포인트가 부족해요. 포인트를 충전한 뒤 다시 시도해 주세요."); throw e; }
});
