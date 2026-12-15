import { z } from "zod";
import { listApps, createApp } from "@aude/core/identity";
import { isEnterprise } from "@aude/core/workspaces";
import { accountsUrl } from "@aude/core/env";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  return wrap(async () => ({ apps: await listApps(id, u), enterprise: await isEnterprise(id), issuer: accountsUrl() }));
});
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  await rateLimit(`idapp:${u.id}`, 30, 3600);
  const b = await body(req, z.object({ name: z.string().max(60), redirectUris: z.array(z.string().max(500)).max(20), confidential: z.boolean() }));
  return wrap(() => createApp(id, u, b));
});
