import type { NextRequest } from "next/server";
import { isIP } from "node:net";
import { updateDdns } from "@aude/core/ddns";
import { clientIp } from "@/lib/session";
import { rateLimit } from "@/lib/http";

/**
 * 동적 DNS 갱신 (api.audest.kr/ddns/update). 공유기 · 스크립트가 부른다.
 *   ?token=ddns_…  [&ip=1.2.3.4 | 2001:db8::1]   ip 가 없으면 부른 곳의 IP
 * 답은 글자 한 줄: "good 1.2.3.4" (바꿈) · "nochg 1.2.3.4" (그대로) · "badauth" · "error 이유"
 */
async function handle(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const token = q.get("token") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const text = (s: string, status = 200) => new Response(s + "\n", { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  // 토큰마다, 그리고 부른 곳마다 (토큰을 바꿔 가며 찍어 보지 못하게)
  try { await rateLimit(`ddns:${token.slice(0, 40)}`, 30, 600); await rateLimit(`ddns-ip:${await clientIp()}`, 120, 600); } catch { return text("error 너무 자주 불렀어요. 5분마다 한 번이면 충분해요.", 429); }
  const ip = (q.get("ip") ?? q.get("myip") ?? (await clientIp())).trim();
  if (!isIP(ip)) return text("error IP 가 맞지 않아요.", 400);
  try {
    const r = await updateDdns(token, ip);
    return text(`${r.status} ${r.ip}`);
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 401) return text("badauth", 401);
    return text(`error ${e instanceof Error ? e.message : "실패했어요."}`, 400);
  }
}
export const GET = handle;
export const POST = handle;
