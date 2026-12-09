import { checkMcServer } from "@aude/core/publicTools";
import { route, rateLimit, bad } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 누구나: 마크 서버 상태 (주소 → 접속자 · 버전 · MOTD · 아이콘) */
export const GET = route(async (req) => {
  await rateLimit(`pub-mc:${await clientIp()}`, 30, 600);
  const a = req.nextUrl.searchParams.get("address") ?? "";
  if (!a.trim() || a.length > 260) throw bad("서버 주소를 넣어 주세요.");
  return checkMcServer(a);
});
