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
  const r = await fetch(url, { method: req.method, headers: { accept: req.headers.get("accept") ?? "*/*", "accept-encoding": req.headers.get("accept-encoding") ?? "" }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r) return new Response("지도 서버에 닿지 않아요. 서버가 켜져 있는지 확인해 주세요.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } });
  const h = new Headers();
  for (const k of ["content-type", "content-encoding", "cache-control", "last-modified", "etag"]) { const v = r.headers.get(k); if (v) h.set(k, v); }
  return new Response(r.body, { status: r.status, headers: h });
}
export const GET = proxy;
export const HEAD = proxy;
