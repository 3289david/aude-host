import { updateDdns } from "@aude/core/edge";
import { sha256 } from "@aude/core/security";
import { rateLimit, route } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 공유기나 컴퓨터가 부르는 DDNS 주소. 결과는 글자로 답한다 (good IP · nochg IP · error 이유) */
const update = route(async (req) => {
  const q = req.nextUrl.searchParams, key = (q.get("key") ?? req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "").slice(0, 100), text = (s: string, status = 200) => new Response(`${s}\n`, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  const me = await clientIp(); await rateLimit(`ddns-ip:${me}`, 120, 600); if (!key) return text("error 키가 없어요", 401); await rateLimit(`ddns:${sha256(key)}`, 30, 600);
  try { const r = await updateDdns(key, q.get("ip") || me || ""); return text(`${r.changed ? "good" : "nochg"} ${r.ip}`); } catch (e) { return text(`error ${e instanceof Error ? e.message : "실패했어요"}`, 400); }
});
export { update as GET, update as POST };
