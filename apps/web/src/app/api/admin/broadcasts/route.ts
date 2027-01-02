import { z } from "zod";
import { createBroadcast, testBroadcast, cancelBroadcast, listBroadcasts, previewAudience, runBroadcasts, renderBroadcast } from "@aude/core/broadcast";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, bad, rateLimit } from "@/lib/http";

const Audience = z.object({ kind: z.enum(["all", "servers", "paid", "emails"]), emails: z.array(z.string().max(320)).max(5000).optional(), nodeId: z.string().max(60).optional(), category: z.string().max(30).optional() });
const Look = z.object({ art: z.string().max(20).nullable().optional(), button: z.object({ label: z.string().trim().min(1).max(30), url: z.string().max(500).regex(/^(https?:\/\/|\/(?!\/))\S+$/, "버튼 주소는 https:// 나 / 로 시작해야 해요.") }).nullable().optional() });
const Draft = z.object({ title: z.string().max(120), body: z.string().max(5000), channels: z.array(z.enum(["inbox", "email", "sms", "discord", "banner"])).min(1).max(5), audience: Audience, ad: z.boolean(), banner: z.object({ level: z.enum(["info", "warning", "danger"]), days: z.number().int().min(1).max(60) }).nullable().optional(), look: Look.nullable().optional(), sendAt: z.string().datetime({ offset: true }).nullable().optional() });
const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

/** 보낸 안내 목록 */
export const GET = route(async () => { await requireAdminArea("users"); return listBroadcasts(); });

export const POST = route(async (req) => {
  const admin = await requireAdminArea("users");
  const b = await body(req, z.discriminatedUnion("do", [
    z.object({ do: z.literal("preview"), audience: Audience, ad: z.boolean() }),
    z.object({ do: z.literal("render"), title: z.string().max(120), body: z.string().max(5000), ad: z.boolean(), look: Look.nullable().optional() }),
    Draft.extend({ do: z.literal("test") }),
    Draft.extend({ do: z.literal("send") }),
    z.object({ do: z.literal("cancel"), id: z.string().max(60) }),
  ]));
  if (b.do === "preview") return previewAudience(b.audience, b.ad);
  if (b.do === "render") return { html: renderBroadcast(b) };
  if (b.do === "cancel") { await cancelBroadcast(b.id); await logActivity({ userId: admin.id, action: "admin.broadcast.cancel", meta: { id: b.id } }); return { ok: true }; }
  if (b.do === "test") { await rateLimit(`bc-test:${admin.id}`, 20, 3600); return wrap(() => testBroadcast(admin, { ...b, sendAt: null })); }
  await rateLimit(`bc-send:${admin.id}`, 10, 3600);
  const row = await wrap(() => createBroadcast(admin.id, { ...b, sendAt: b.sendAt ? new Date(b.sendAt) : null }));
  await logActivity({ userId: admin.id, action: "admin.broadcast.send", meta: { id: row.id, title: row.title, channels: row.channels, audience: row.audience.kind, total: row.total, ad: row.ad } });
  // 워커를 기다리지 않고 첫 묶음을 바로 보낸다
  void runBroadcasts().catch((e) => console.error("[broadcast]", e));
  return row;
});
