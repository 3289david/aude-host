import { createHmac } from "node:crypto";
import { db, t, eq } from "@aude/db";
import { safeEqual } from "@aude/core/security";
import { edgeState, edgeReport } from "@aude/core/ipv6";
import { route, HttpError, rateLimit } from "@/lib/http";
import type { NextRequest } from "next/server";

/**
 * IPv6 엣지(BGP 를 받는 VPS)의 aude-net 에이전트 전용 (ROLE=edge).
 * 서명: HEX(HMAC-SHA256(엣지 키, "{ts}.{METHOD}.{path}.{body}")), ts 는 ±60초
 */
async function edge(req: NextRequest, raw: string) {
  const id = req.headers.get("x-aude-edge") ?? "", ts = req.headers.get("x-aude-ts") ?? "", sig = req.headers.get("x-aude-sig") ?? "";
  if (!id || !/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 60) throw new HttpError(401, "stale request");
  await rateLimit(`edge6:${id}`, 30, 60);
  const e = await db.query.ip6Edges.findFirst({ where: eq(t.ip6Edges.id, id) });
  if (!e) throw new HttpError(401, "unknown edge");
  const want = createHmac("sha256", e.secret).update(`${ts}.${req.method}.${new URL(req.url).pathname}.${raw}`).digest("hex");
  if (!safeEqual(sig, want)) throw new HttpError(401, "bad signature");
  return e;
}

export const GET = route(async (req) => {
  const e = await edge(req, "");
  return edgeState(e.id);
});

export const POST = route(async (req) => {
  const raw = await req.text();
  if (raw.length > 100_000) throw new HttpError(413, "too large");
  const e = await edge(req, raw);
  await edgeReport(e.id, JSON.parse(raw) as { publicKey?: string });
  return { ok: true };
});
