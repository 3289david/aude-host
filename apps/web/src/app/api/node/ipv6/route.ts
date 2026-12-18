import { createHmac } from "node:crypto";
import { db, t, eq } from "@aude/db";
import { safeEqual } from "@aude/core/security";
import { desiredState, applyReport, syncAaaa, type AgentReport } from "@aude/core/ipv6";
import { route, HttpError, rateLimit } from "@/lib/http";
import type { NextRequest } from "next/server";

/**
 * 노드의 aude-net 에이전트 전용.
 * 서명: HEX(HMAC-SHA256(노드 agentSecret, "{ts}.{METHOD}.{path}.{body}")), ts 는 ±60초
 */
async function node(req: NextRequest, raw: string) {
  const id = req.headers.get("x-aude-node") ?? "", ts = req.headers.get("x-aude-ts") ?? "", sig = req.headers.get("x-aude-sig") ?? "";
  if (!id || !/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 60) throw new HttpError(401, "stale request");
  await rateLimit(`node6:${id}`, 30, 60);
  const n = await db.query.nodes.findFirst({ where: eq(t.nodes.id, id) });
  if (!n?.agentSecret) throw new HttpError(401, "unknown node");
  const want = createHmac("sha256", n.agentSecret).update(`${ts}.${req.method}.${new URL(req.url).pathname}.${raw}`).digest("hex");
  if (!safeEqual(sig, want)) throw new HttpError(401, "bad signature");
  return n;
}

export const GET = route(async (req) => {
  const n = await node(req, "");
  return desiredState(n.id);
});

export const POST = route(async (req) => {
  const raw = await req.text();
  if (raw.length > 2_000_000) throw new HttpError(413, "too large");
  const n = await node(req, raw);
  const first = !n.ip6AgentAt;
  await applyReport(n.id, JSON.parse(raw) as AgentReport);
  // 에이전트가 처음 살아나면 기다리던 AAAA 를 붙인다
  if (first) await syncAaaa().catch(() => undefined);
  return { ok: true };
});
