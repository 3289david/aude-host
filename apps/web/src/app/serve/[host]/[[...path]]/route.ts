import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { bucketSiteFile, bucketSiteForHost } from "@aude/core/edge";
import { followLink, linkHost } from "@aude/core/domainApps";
import { read } from "@aude/core/s3/store";
import { siteForHost, resolveSiteFile, contentType } from "@aude/core/sites";

export const dynamic = "force-dynamic";

const page = (status: number, msg: string) => new Response(`<!doctype html><meta charset="utf-8"><title>${status}</title><body style="font-family:sans-serif;padding:3rem;color:#333">${msg}`, { status, headers: { "content-type": "text/html; charset=utf-8" } });

/** 저장소의 파일로 여는 사이트. 영상을 앞뒤로 넘길 수 있게 Range 를 받는다 */
async function bucket(req: NextRequest, site: Parameters<typeof bucketSiteFile>[0], pathname: string, head: boolean) {
  const hit = await bucketSiteFile(site, pathname); if (!hit) return page(404, "페이지가 없어요.");
  if ("to" in hit) return new Response(null, { status: 301, headers: { location: hit.to + req.nextUrl.search } });
  const { file: f, type } = hit, etag = `"${f.etag}"`, h: Record<string, string> = { "content-type": type, etag, "accept-ranges": "bytes", "x-content-type-options": "nosniff", "cache-control": type.startsWith("text/html") ? "no-cache" : "public, max-age=300", ...f.headers };
  if (hit.status === 200 && req.headers.get("if-none-match")?.replace(/^W\//, "") === etag) return new Response(null, { status: 304, headers: { etag } });
  const g = hit.status === 200 ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "") : null; let from = 0, to = f.size - 1, status = hit.status;
  if (g && (g[1] || g[2])) {
    if (g[1]) { from = Number(g[1]); if (g[2]) to = Math.min(to, Number(g[2])); } else from = Math.max(0, f.size - Number(g[2]));
    if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${f.size}` } }); status = 206; h["content-range"] = `bytes ${from}-${to}/${f.size}`;
  }
  h["content-length"] = String(f.size ? to - from + 1 : 0);
  return new Response(head || !f.size ? null : Readable.toWeb(read(f.id, from, to)) as ReadableStream, { status, headers: h });
}

async function serve(req: NextRequest, ctx: { params: Promise<{ host: string }> }, head: boolean) {
  if (req.headers.get("x-aude-site") !== "1") return page(404, "Not found");
  const { host } = await ctx.params;
  const site = await siteForHost(host.toLowerCase());
  const pathname = req.headers.get("x-aude-path") ?? "/";
  if (!site) { const b = await bucketSiteForHost(host.toLowerCase()); if (b) return bucket(req, b.site, pathname, head);
    const l = await linkHost(host.toLowerCase()); if (!l) return page(404, "연결된 사이트가 없어요.");
    const to = await followLink(l, pathname, { count: !head && !/prefetch|preview/i.test(req.headers.get("sec-purpose") ?? req.headers.get("purpose") ?? ""), agent: req.headers.get("user-agent") ?? "" });
    return to ? new Response(null, { status: 302, headers: { location: new URL(to).href, "cache-control": "no-store" } }) : page(404, "없는 주소예요."); }
  const hit = await resolveSiteFile(site, pathname);
  if (!hit) return page(404, "페이지가 없어요.");
  const st = await stat(hit.file);
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const type = contentType(hit.file);
  const headers: Record<string, string> = {
    "content-type": type, "content-length": String(st.size), etag, "x-content-type-options": "nosniff",
    "cache-control": type.startsWith("text/html") ? "no-cache" : "public, max-age=300",
  };
  if (hit.status === 200 && req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: { etag } });
  if (head) return new Response(null, { status: hit.status, headers });
  return new Response(Readable.toWeb(createReadStream(hit.file)) as ReadableStream, { status: hit.status, headers });
}

export const GET = (req: NextRequest, ctx: { params: Promise<{ host: string }> }) => serve(req, ctx, false);
export const HEAD = (req: NextRequest, ctx: { params: Promise<{ host: string }> }) => serve(req, ctx, true);
