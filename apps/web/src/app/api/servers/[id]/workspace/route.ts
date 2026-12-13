import { z } from "zod";
import { moveServer } from "@aude/core/workspaces";
import { route, requireUser, body, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 서버를 워크스페이스로 옮기기 (null 이면 개인으로) */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ workspaceId: z.string().nullable() }));
  try { await moveServer(id, u, b.workspaceId, await clientIp()); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
  return { ok: true };
});
