import { z } from "zod";
import { listSiteMail, readSiteMail, moveSiteMail, replySiteMail, siteMailDomains } from "@aude/core/adminMail";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, bad, rateLimit } from "@/lib/http";

const wrap = async <T,>(fn: () => Promise<T>) => { try { return await fn(); } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); } };

/** 회사 주소로 온 메일: ?folder=inbox|archive|spam&q=  또는  ?id= (열면 읽음) */
export const GET = route(async (req) => {
  await requireAdminArea("support");
  const p = req.nextUrl.searchParams, id = p.get("id");
  if (id) return wrap(() => readSiteMail(id));
  const folder = z.enum(["inbox", "archive", "spam"]).catch("inbox").parse(p.get("folder"));
  return { mails: await listSiteMail(folder, p.get("q")?.slice(0, 100) || undefined), domains: siteMailDomains() };
});

export const POST = route(async (req) => {
  const admin = await requireAdminArea("support");
  const b = await body(req, z.discriminatedUnion("do", [
    z.object({ do: z.literal("reply"), id: z.string().max(60), text: z.string().max(20_000) }),
    z.object({ do: z.literal("move"), ids: z.array(z.string().max(60)).max(200), folder: z.enum(["inbox", "archive", "spam"]).optional(), read: z.boolean().optional(), erase: z.boolean().optional() }),
  ]));
  if (b.do === "reply") {
    await rateLimit(`admin-reply:${admin.id}`, 200, 3600);
    await wrap(() => replySiteMail(b.id, b.text)); await logActivity({ userId: admin.id, action: "admin.mail.reply", meta: { id: b.id } }); return { ok: true };
  }
  await moveSiteMail(b.ids, b); return { ok: true };
});
