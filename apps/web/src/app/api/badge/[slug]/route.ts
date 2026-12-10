import type { NextRequest } from "next/server";
import { db, t, eq, and } from "@aude/db";
import { ops } from "@aude/core/serverOps";

/** 상태 배지 SVG (/api/badge/<slug>) */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const s = await db.query.servers.findFirst({ where: and(eq(t.servers.statusSlug, slug.replace(/\.svg$/, "")), eq(t.servers.statusPublic, true)) });
  let label = "unknown", color = "#9ca3af";
  if (s) {
    if (s.maintenance) { label = "maintenance"; color = "#f59e0b"; }
    else if (s.status !== "ACTIVE") { label = "offline"; color = "#ef4444"; }
    else {
      try {
        const st = (await ops.resources(s)).state;
        label = st === "running" ? "online" : st;
        color = st === "running" ? "#22c55e" : st === "starting" ? "#f59e0b" : "#ef4444";
      } catch { label = "unknown"; }
    }
  }
  const left = "Audest Hosting", lw = 100, rw = 8 + label.length * 7;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="20" role="img" aria-label="${left}: ${label}"><linearGradient id="g" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient><rect rx="3" width="${lw + rw}" height="20" fill="#555"/><rect rx="3" x="${lw}" width="${rw}" height="20" fill="${color}"/><rect rx="3" width="${lw + rw}" height="20" fill="url(#g)"/><g fill="#fff" text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11"><text x="${lw / 2}" y="14">${left}</text><text x="${lw + rw / 2}" y="14">${label}</text></g></svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=60" } });
}
