import { lookupDns } from "@aude/core/publicTools";
import { route, rateLimit, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 누구나: 도메인 DNS 레코드 조회 */
export const GET = route(async (req) => {
  await rateLimit(`pub-dns:${await clientIp()}`, 30, 600);
  const n = req.nextUrl.searchParams.get("name") ?? "";
  if (!n.trim() || n.length > 260) throw bad("도메인을 넣어 주세요.");
  return lookupDns(n);
});
