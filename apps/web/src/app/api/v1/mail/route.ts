import { z } from "zod";
import { sendByApi } from "@aude/core/mailbox";
import { route, body, apiTokenUser, forbidden } from "@/lib/http";
import { run } from "@/lib/run";

export const POST = route(async (req) => {
  const { user, token } = await apiTokenUser(req, "mail:send"), to = z.string().email().max(320);
  if (token.workspaceId) throw forbidden("회사 토큰으로는 메일을 보낼 수 없어요.");
  const b = await body(req, z.object({ from: z.string().max(320), name: z.string().max(60).optional(), to: z.union([to, z.array(to).min(1).max(20)]), subject: z.string().min(1).max(200), text: z.string().max(200_000).optional(), html: z.string().max(500_000).optional(), replyTo: to.optional() }));
  return run(() => sendByApi(user.id, { ...b, to: Array.isArray(b.to) ? b.to : [b.to] }));
});
