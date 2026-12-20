import { z } from "zod";
import { listWsTokens, createWsToken, revokeWsToken, WS_TOKEN_SCOPES } from "@aude/core/enterprise";
import { route, requireUser, body, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
/** 회사 API 토큰 */
export const GET = route<{ id: string }>(async (_req, { id }) => { const u = await requireUser(); return wrap(async () => ({ tokens: await listWsTokens(id, u), scopes: WS_TOKEN_SCOPES })); });
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ name: z.string().min(1).max(50), scopes: z.array(z.enum(WS_TOKEN_SCOPES)).min(1), days: z.number().int() }));
  const ip = await clientIp();
  return wrap(() => createWsToken(id, u, b, ip));
});
export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ tokenId: z.string() }));
  const ip = await clientIp();
  await wrap(() => revokeWsToken(id, u, b.tokenId, ip));
  return { ok: true };
});
