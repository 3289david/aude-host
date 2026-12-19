import { z } from "zod";
import { phoneOverview, startLine } from "@aude/core/phoneIvr";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

const Perms = z.object({ power: z.boolean(), console: z.boolean(), backup: z.boolean() }).partial();

/** 문자 관리: 등록한 번호 · 서버 · 최근 기록 */
export const GET = route(async () => {
  const u = await requireUser();
  return phoneOverview(u.id);
});

/** 번호 추가: 인증 코드를 받아 그 번호로 070 에 보내면 등록된다 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`phone-line:${u.id}`, 10, 3600);
  const b = await body(req, z.object({ label: z.string().max(30), perms: Perms.optional(), serverIds: z.array(z.string()).max(50).nullable().optional(), confirm: z.boolean().optional() }));
  try { return await startLine(u.id, b); } catch (e) { throw bad(e instanceof Error ? e.message : "번호를 추가하지 못했어요."); }
});
