import { z } from "zod";
import { zoneAccess, checkZone, removeZone, moveZone } from "@aude/core/zones";
import { route, requireUser, body, bad } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  return wrap(() => zoneAccess(id, u));
});

/** 네임서버 바꿨는지 다시 확인 */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  return wrap(() => checkZone(id, u));
});

/** 워크스페이스로 옮기기 */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ workspaceId: z.string().nullable() }));
  await wrap(() => moveZone(id, u, b.workspaceId));
  return { ok: true };
});

export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const u = await requireUser();
  await wrap(() => removeZone(id, u));
  return { ok: true };
});
