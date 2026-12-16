import { noticeOf } from "@aude/core/domainApps";

/** 손님 사이트의 점검 화면. 검색 엔진이 점검 내용을 저장하지 않게 503 으로 답한다 */
export const dynamic = "force-dynamic";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const z = await noticeOf((await ctx.params).id); if (!z) return new Response("Not found", { status: 404 });
  // 점검이 끝났으면 사이트로 돌려보낸다
  if (!z.notice) return new Response(null, { status: 302, headers: { location: `https://${z.name}/`, "cache-control": "no-store" } });
  const { title, text } = z.notice;
  return new Response(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${esc(title)}</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#05060a;color:#fff;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif"><main style="max-width:520px;text-align:center;padding:24px"><img src="/img/domains/server.webp" alt="" width="200" style="max-width:60vw"><p style="margin:16px 0 0;color:#b9a5ff;font-weight:700">${esc(z.name)}</p><h1 style="font-size:32px;margin:8px 0 12px">${esc(title)}</h1><p style="margin:0;color:#a1a1aa;line-height:1.7;white-space:pre-line">${esc(text)}</p><a href="https://${esc(z.name)}/" style="display:inline-block;margin-top:28px;padding:12px 26px;border-radius:999px;background:#fff;color:#05060a;text-decoration:none;font-weight:700">다시 열기</a></main></body></html>`, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "1800", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'" } });
}
