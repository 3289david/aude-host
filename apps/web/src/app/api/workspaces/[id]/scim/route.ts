import { scimStatus, rotateScimToken, disableScim } from "@aude/core/scim";
import { route, requireUser, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

/** SCIM 상태 */
export const GET = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); return wrap(() => scimStatus(id, u)); });
/** 새 토큰 (한 번만 보여 준다) */
export const POST = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); const ip = await clientIp(); return wrap(() => rotateScimToken(id, u, ip)); });
/** 끄기 */
export const DELETE = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); const ip = await clientIp(); await wrap(() => disableScim(id, u, ip)); return { ok: true }; });
