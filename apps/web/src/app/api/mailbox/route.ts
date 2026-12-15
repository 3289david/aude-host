import { z } from "zod";
import * as M from "@aude/core/mailbox";
import { route, requireUser, requireVerifiedUser, body, rateLimit } from "@/lib/http";
import { run } from "@/lib/cloudHttp";

const FOLDERS = ["inbox", "sent", "spam", "trash", "star"] as const;
export const GET = route(async (req) => {
  const u = { id: (await requireUser()).id }, q = (k: string) => req.nextUrl.searchParams.get(k) || undefined;
  if (q("file")) {
    const f = await run(() => M.mailFile(u, q("id") ?? "", Number(q("file"))));
    return new Response(new Uint8Array(f.data), { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, "cache-control": "private, no-store" } });
  }
  return run(async () => (q("id") ? M.readMessage(u, q("id")!) : q("box") ? M.listMessages(u, q("box")!, FOLDERS.find((f) => f === q("folder")) ?? "inbox", { q: q("q"), before: q("before") }) : M.listBoxes(u)));
});
const s = (n: number) => z.string().max(n), ids = z.array(s(60)).min(1).max(200);
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("create"), zoneId: s(60), local: s(64), name: s(60) }), z.object({ do: z.literal("update"), box: s(60), name: s(60).optional(), signature: s(1000).optional(), autoReply: s(2000).nullable().optional() }), z.object({ do: z.literal("delete"), box: s(60) }),
  z.object({ do: z.literal("change"), box: s(60), ids, read: z.boolean().optional(), star: z.boolean().optional(), folder: z.enum(["inbox", "spam", "trash"]).optional(), erase: z.boolean().optional() }),
  z.object({ do: z.literal("send"), box: s(60), to: s(4000), cc: s(4000).optional(), subject: s(200), text: s(200_000), replyId: s(60).optional(), files: z.array(z.object({ name: s(200), type: s(100), data: z.string() })).max(20).optional() }),
  z.object({ do: z.literal("provider"), zoneId: s(60), id: z.enum(Object.keys(M.MAIL_PROVIDERS) as [keyof typeof M.MAIL_PROVIDERS]) }),
]);
export const POST = route(async (req) => {
  const user = await requireVerifiedUser(), u = { id: user.id }; await rateLimit(`mailbox:${u.id}`, 300, 600);
  const b = await body(req, Act); if (b.do === "send") await rateLimit(`zone-send:${u.id}`, 30, 600);
  const r = await run<unknown>(() => { switch (b.do) {
    case "create": return M.createBox(b.zoneId, u, b.local, b.name); case "update": return M.updateBox(b.box, u, b); case "delete": return M.deleteBox(b.box, u);
    case "change": return M.changeMessages(u, b.box, b.ids, b); case "send": return M.sendFromBox(u, b.box, b); case "provider": return M.useProvider(b.zoneId, u, b.id);
  } });
  return r ?? { ok: true };
});
