import { z } from "zod";
import { createWorkspace, myWorkspaces } from "@aude/core/workspaces";
import { route, requireUser, requireVerifiedUser, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

/** 내 워크스페이스 목록 */
export const GET = route(async () => {
  const u = await requireUser();
  return myWorkspaces(u.id);
});

/** 워크스페이스 만들기 */
export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  await rateLimit(`ws-create:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ name: z.string().min(2).max(40) }));
  return wrap(() => createWorkspace(u.id, b.name));
});
