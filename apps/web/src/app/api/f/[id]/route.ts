import type { NextRequest } from "next/server";
import { formTarget, fromZone, receive } from "@aude/core/domainApps";
import { HttpError, rateLimit } from "@/lib/http";
import { clientIp } from "@/lib/session";

/** 손님 사이트의 문의 폼이 보내는 곳. 로그인 쿠키를 쓰지 않고, 그 도메인의 페이지에서 온 것만 받는다 */
const MAX = 64 * 1024;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (status: number, title: string, text: string, back: string) => new Response(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${esc(title)}</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#fafafa;color:#18181b;font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif"><main style="text-align:center;padding:24px"><h1 style="font-size:26px;margin:0 0 8px">${esc(title)}</h1><p style="margin:0;color:#71717a">${esc(text)}</p><a href="${esc(back)}" style="display:inline-block;margin-top:24px;padding:12px 24px;border-radius:999px;background:#18181b;color:#fff;text-decoration:none;font-weight:600">돌아가기</a></main></body></html>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" } });

async function fields(req: NextRequest): Promise<[string, string][]> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX) throw new HttpError(413, "내용이 너무 길어요.");
  const buf = await req.arrayBuffer(); if (buf.byteLength > MAX) throw new HttpError(413, "내용이 너무 길어요.");
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) { const j = JSON.parse(Buffer.from(buf).toString("utf8")) as unknown; if (!j || typeof j !== "object" || Array.isArray(j)) throw new HttpError(400, "내용을 확인해 주세요."); return Object.entries(j).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)).map(([k, v]) => [k, String(v)]); }
  const f = await new Response(buf, { headers: { "content-type": type } }).formData(); return [...f.entries()].flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as [string, string]] : []));
}
const cors = (origin: string) => ({ "access-control-allow-origin": origin, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type, accept", vary: "origin" });
type Ctx = { params: Promise<{ id: string }> };

export async function OPTIONS(req: NextRequest, ctx: Ctx) {
  const f = await formTarget((await ctx.params).id), o = req.headers.get("origin"); return new Response(null, { status: 204, headers: f && o && fromZone(o, f.zone) ? cors(o) : {} });
}
export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params, f = await formTarget(id), origin = req.headers.get("origin"), wants = /application\/json/.test(`${req.headers.get("accept") ?? ""} ${req.headers.get("content-type") ?? ""}`);
  if (!f) return page(404, "없는 폼이에요", "주소를 다시 확인해 주세요.", "/");
  const home = `https://${f.zone}/`, end = (status: number, title: string, text: string) => (wants ? Response.json(status < 400 ? { ok: true } : { error: text }, { status, headers: origin && fromZone(origin, f.zone) ? cors(origin) : {} }) : page(status, title, text, home));
  if (!origin || !fromZone(origin, f.zone)) return end(403, "보낼 수 없어요", `${f.zone} 의 페이지에서만 보낼 수 있어요.`);
  try {
    await rateLimit(`form:${id}:${await clientIp()}`, 5, 60); await rateLimit(`form-day:${id}`, 500, 86_400);
    const data = await fields(req); await receive(f, data);
    const next = data.find(([k]) => k === "_next")?.[1], to = next ? new URL(next, home) : null;
    if (!wants && to && /^https?:$/.test(to.protocol) && fromZone(to.origin, f.zone)) return new Response(null, { status: 303, headers: { location: to.toString() } });
    return end(200, "보냈어요", "내용을 잘 받았어요.");
  } catch (e) {
    if (e instanceof HttpError) return end(e.status, "보내지 못했어요", e.status === 429 ? "너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요." : e.message);
    const m = e instanceof Error ? e.message : ""; if (/[가-힣]/.test(m)) return end(400, "보내지 못했어요", m); console.error("[form]", id, e); return end(400, "보내지 못했어요", "내용을 확인하고 다시 보내 주세요.");
  }
}
