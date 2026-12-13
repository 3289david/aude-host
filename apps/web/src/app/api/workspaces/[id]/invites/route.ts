import { z } from "zod";
import { inviteMember, cancelInvite } from "@aude/core/workspaces";
import { route, requireVerifiedUser, requireUser, body, bad, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireVerifiedUser();
  await rateLimit(`ws-invite:${u.id}`, 50, 3600);
  const b = await body(req, z.object({ email: z.string().email().max(200), role: z.enum(["ADMIN", "MEMBER", "BILLING", "VIEWER"]) }));
  await wrap(async () => inviteMember(id, u, b.email, b.role, await clientIp()));
  return { ok: true };
});

export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ inviteId: z.string() }));
  await wrap(() => cancelInvite(id, u, b.inviteId));
  return { ok: true };
});
