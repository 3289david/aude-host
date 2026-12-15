import { z } from "zod";
import { setMemberRole, removeMember, logoutMember, WS_ROLES } from "@aude/core/workspaces";
import { route, requireUser, body, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };
const Role = z.enum(WS_ROLES as [string, ...string[]]);

/** 역할 바꾸기 (OWNER 로 바꾸면 소유권 넘기기) */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ userId: z.string(), role: Role }));
  await wrap(async () => setMemberRole(id, u, b.userId, b.role as never, await clientIp()));
  return { ok: true };
});

/** 내보내기 · 나가기 */
export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ userId: z.string() }));
  await wrap(async () => removeMember(id, u, b.userId, await clientIp()));
  return { ok: true };
});

/** 회사 도메인 직원을 모든 기기에서 로그아웃 (기업) */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ userId: z.string() }));
  await wrap(async () => logoutMember(id, u, b.userId, await clientIp()));
  return { ok: true };
});
