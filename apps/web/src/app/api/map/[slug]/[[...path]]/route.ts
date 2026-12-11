import { db, t, sql } from "@aude/db";
import { serverEndpoint } from "@aude/core/domains";
import type { NextRequest } from "next/server";

async function target(slug: string) {
  const [s] = await db.select().from(t.servers).where(sql`${t.servers.features}->'map'->>'slug' = ${slug}`).limit(1);
  const m = s?.features.map;
  if (!s || !m || m.state !== "ON" || !m.port || !m.public) return null;
  const ep = await serverEndpoint(s).catch(() => null);
  return ep ? `http://${ep.ip}:${m.port}` : null;
}

async function proxy(req: NextRequest, ctx: { params: Promise<{ slug: string; path?: string[] }> }) {
  const { slug, path = [] } = await ctx.params;
  const base = await target(slug);
  if (!base) return new Response("지도가 꺼져 있거나 비공개예요.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const url = `${base}/${path.map(encodeURIComponent).join("/")}${req.nextUrl.search}`;
  // redirect: "manual": 손님 서버가 내부 주소로 넘기는 응답을 우리 서버가 따라가지 않게 (SSRF)
  const r = await fetch(url, { method: req.method, redirect: "manual", headers: { accept: req.headers.get("accept") ?? "*/*", "accept-encoding": req.headers.get("accept-encoding") ?? "" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r) return new Response("지도 서버에 닿지 않아요. 서버가 켜져 있는지 확인해 주세요.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } });
  const h = new Headers();
  for (const k of ["content-type", "content-encoding", "cache-control", "last-modified", "etag"]) { const v = r.headers.get(k); if (v) h.set(k, v); }
  // 지도 파일은 손님이 마음대로 바꿀 수 있다. 우리 주소(dash)에서 열리니, 스크립트가 보는 사람의 로그인으로
  // 우리 API 를 부르지 못하게 따로 떨어진 출처(sandbox, allow-same-origin 없음)로 연다. 지도 파일끼리는 CORS 로 읽게 한다.
  h.set("content-security-policy", "sandbox allow-scripts allow-popups allow-forms allow-downloads allow-pointer-lock");
  h.set("access-control-allow-origin", "*");
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "no-referrer");
  const loc = r.headers.get("location");
  // 지도 안의 상대 경로로 넘기는 것만 그대로 전한다
  if (r.status >= 300 && r.status < 400) {
    if (!loc || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(loc)) return new Response(null, { status: 404, headers: h });
    h.set("location", loc);
  }
  return new Response(r.body, { status: r.status, headers: h });
}
export const GET = proxy;
export const HEAD = proxy;
