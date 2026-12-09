import { checkPort } from "@aude/core/publicTools";
import { route, rateLimit, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 누구나: 포트가 바깥에서 열려 있는지 (포트 스캐너로 못 쓰게 횟수를 적게) */
export const GET = route(async (req) => {
  await rateLimit(`pub-port:${await clientIp()}`, 10, 600);
  const h = req.nextUrl.searchParams.get("host") ?? "";
  const p = Number(req.nextUrl.searchParams.get("port"));
  if (!h.trim() || h.length > 260) throw bad("주소를 넣어 주세요.");
  return checkPort(h, p);
});
