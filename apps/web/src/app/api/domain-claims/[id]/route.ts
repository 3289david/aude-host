import { z } from "zod";
import { checkClaim, claimView, dropClaim, mailClaim } from "@aude/core/domainVerify";
import { body, rateLimit, requireUser, requireVerifiedUser, route } from "@/lib/http";
import { run } from "@/lib/run";

export const GET = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); return run(() => claimView(u, id)); });
const Act = z.discriminatedUnion("do", [z.object({ do: z.literal("check"), method: z.enum(["txt", "cname", "ns"]) }), z.object({ do: z.literal("mail"), to: z.string().max(300) })]);
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireVerifiedUser(), b = await body(req, Act);
  if (b.do === "check") { await rateLimit(`claim:${u.id}`, 60, 600); return { zoneId: (await run(() => checkClaim(u, id, b.method)))?.id ?? null }; }
  // 남의 도메인으로 메일을 쏟아 보내지 못하게, 사람마다 · 도메인마다 센다
  await rateLimit(`claim-mail:${u.id}`, 5, 3600); await rateLimit(`claim-mail-to:${b.to.split("@")[1] ?? ""}`, 5, 86_400); return run(() => mailClaim(u, id, b.to));
});
export const DELETE = route<{ id: string }>(async (_req, { id }) => { await dropClaim(await requireUser(), id); return { ok: true }; });
