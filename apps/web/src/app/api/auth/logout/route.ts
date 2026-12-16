import { cookies } from "next/headers";
import { route } from "@/lib/http";
import { cookieDomain, destroySession } from "@/lib/session";
import { WS_COOKIE } from "@/lib/ws";

export const POST = route(async () => {
  await destroySession();
  // 다음에 로그인하면 워크스페이스부터 다시 고른다
  (await cookies()).set(WS_COOKIE, "", { path: "/", maxAge: 0, domain: cookieDomain() });
  return { ok: true };
});
