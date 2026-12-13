import { z } from "zod";
import { mailRouting, enableMailRouting, addForward, removeForward, setCatchAll } from "@aude/core/zones";
import { mailSendStatus, setupSending, sendFromDomain } from "@aude/core/mailSend";
import { route, requireUser, requireVerifiedUser, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

/** 메일 전달(받기) · 보내기 상태 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  return wrap(async () => ({ routing: await mailRouting(id, u).catch((e: Error) => ({ error: e.message })), sending: await mailSendStatus(id, u) }));
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireVerifiedUser();
  await rateLimit(`zone-mail:${u.id}`, 60, 600);
  const b = await body(req, z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("enableRouting") }),
    z.object({ kind: z.literal("addForward"), local: z.string().max(64), to: z.string().email().max(200) }),
    z.object({ kind: z.literal("removeForward"), ruleId: z.string().max(100) }),
    z.object({ kind: z.literal("catchAll"), to: z.string().email().max(200).nullable() }),
    z.object({ kind: z.literal("setupSend") }),
    z.object({ kind: z.literal("send"), fromLocal: z.string().max(64), fromName: z.string().max(60).optional(), to: z.string().max(2000), subject: z.string().min(1).max(200), text: z.string().min(1).max(50_000), replyTo: z.string().email().optional() }),
  ]));
  await wrap(async () => {
    if (b.kind === "enableRouting") return enableMailRouting(id, u);
    if (b.kind === "addForward") return addForward(id, u, b.local, b.to);
    if (b.kind === "removeForward") return removeForward(id, u, b.ruleId);
    if (b.kind === "catchAll") return setCatchAll(id, u, b.to);
    if (b.kind === "setupSend") return setupSending(id, u);
    await rateLimit(`zone-send:${u.id}`, 30, 600);
    return sendFromDomain(id, u, b);
  });
  return { ok: true };
});
