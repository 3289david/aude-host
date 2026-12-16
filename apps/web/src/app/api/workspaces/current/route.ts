import { z } from "zod";
import { cookies } from "next/headers";
import { bad, body, requireUser, route } from "@/lib/http";
import { cookieDomain } from "@/lib/session";
import { workspaces, WS_COOKIE } from "@/lib/ws";

export const GET = route(async () => workspaces((await requireUser()).id));
/** 워크스페이스 바꾸기. 서버와 도메인 주소가 함께 쓰도록 상위 도메인에 둔다 */
export const POST = route(async (req) => {
  const u = await requireUser(), { id } = await body(req, z.object({ id: z.string().max(60) })); if (!(await workspaces(u.id)).list.some((w) => w.id === id)) throw bad("워크스페이스를 찾을 수 없어요.");
  (await cookies()).set(WS_COOKIE, id, { path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production", maxAge: 31_536_000, domain: cookieDomain() }); return { ok: true };
});
