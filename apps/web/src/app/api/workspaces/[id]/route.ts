import { z } from "zod";
import { workspaceDetail, renameWorkspace } from "@aude/core/workspaces";
import { route, requireUser, body, bad } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  return wrap(() => workspaceDetail(id, u));
});

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ name: z.string().min(2).max(40) }));
  await wrap(() => renameWorkspace(id, u, b.name));
  return { ok: true };
});
