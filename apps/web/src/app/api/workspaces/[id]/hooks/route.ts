import { z } from "zod";
import { listHooks, addHook, removeHook } from "@aude/core/workspaces";
import { route, requireUser, body, bad } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
/** 감사 기록을 회사 시스템으로 보내는 웹훅 */
export const GET = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); return wrap(() => listHooks(id, u)); });
export const POST = route<{ id: string }>(async (req, { id }) => { const u = await requireUser(); const b = await body(req, z.object({ url: z.string().max(500) })); return wrap(() => addHook(id, u, b.url)); });
export const DELETE = route<{ id: string }>(async (req, { id }) => { const u = await requireUser(); const b = await body(req, z.object({ hookId: z.string() })); await wrap(() => removeHook(id, u, b.hookId)); return { ok: true }; });
