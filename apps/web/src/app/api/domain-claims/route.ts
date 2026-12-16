import { z } from "zod";
import { approveByMail, listClaims } from "@aude/core/domainVerify";
import { body, rateLimit, requireUser, route } from "@/lib/http";
import { run } from "@/lib/run";
import { clientIp } from "@/lib/session";
import { workspaces } from "@/lib/ws";

/** 소유 확인을 기다리는 도메인 */
export const GET = route(async () => { const u = await requireUser(), { now } = await workspaces(u.id); return (await listClaims(u.id)).filter((c) => (now.personal ? !c.workspaceId : c.workspaceId === now.id)); });
/** 메일의 링크에서 승인 (로그인하지 않은 사람도 누른다. 링크의 값이 열쇠다) */
export const POST = route(async (req) => { await rateLimit(`claim-mail-ok:${await clientIp()}`, 20, 600); const b = await body(req, z.object({ c: z.string().max(60), t: z.string().max(100) })); return run(() => approveByMail(b.c, b.t)); });
