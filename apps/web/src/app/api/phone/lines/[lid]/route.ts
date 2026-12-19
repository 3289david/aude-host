import { z } from "zod";
import { lineState, updateLine, deleteLine } from "@aude/core/phoneIvr";
import { route, requireUser, body, bad } from "@/lib/http";

/** 등록 중인 번호가 인증됐는지 */
export const GET = route<{ lid: string }>(async (_req, { lid }) => {
  const u = await requireUser();
  return lineState(u.id, lid);
});

export const PATCH = route<{ lid: string }>(async (req, { lid }) => {
  const u = await requireUser();
  const b = await body(req, z.object({
    label: z.string().max(30), enabled: z.boolean(), confirm: z.boolean(),
    perms: z.object({ power: z.boolean(), console: z.boolean(), backup: z.boolean() }).partial(),
    serverIds: z.array(z.string()).max(50).nullable(), defaultServerId: z.string().nullable(),
  }).partial());
  try { await updateLine(u.id, lid, b); } catch (e) { throw bad(e instanceof Error ? e.message : "바꾸지 못했어요."); }
  return { ok: true };
});

export const DELETE = route<{ lid: string }>(async (_req, { lid }) => {
  const u = await requireUser();
  await deleteLine(u.id, lid);
  return { ok: true };
});
