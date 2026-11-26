import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { siteForHost, resolveSiteFile, contentType } from "@aude/core/sites";

export const dynamic = "force-dynamic";

const page = (status: number, msg: string) => new Response(`<!doctype html><meta charset="utf-8"><title>${status}</title><body style="font-family:sans-serif;padding:3rem;color:#333">${msg}`, { status, headers: { "content-type": "text/html; charset=utf-8" } });

async function serve(req: NextRequest, ctx: { params: Promise<{ host: string }> }, head: boolean) {
  if (req.headers.get("x-aude-site") !== "1") return page(404, "Not found");
  const { host } = await ctx.params;
  const site = await siteForHost(host.toLowerCase());
  if (!site) return page(404, "연결된 사이트가 없습니다.");
  const pathname = req.headers.get("x-aude-path") ?? "/";
  const hit = await resolveSiteFile(site, pathname);
  if (!hit) return page(404, "페이지가 없습니다.");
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
