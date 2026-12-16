import { z } from "zod";
import { closeLinkHost, createForm, deleteEntry, deleteForm, deleteLink, entriesOf, formsOf, inspect, linksOf, openLinkHost, saveLink, updateForm } from "@aude/core/domainApps";
import { setMaintenance } from "@aude/core/zones";
import { bad, body, rateLimit, requireUser, route } from "@/lib/http";
import { run } from "@/lib/run";

/** 짧은 주소 · 문의 폼 · 받은 문의 */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(), q = req.nextUrl.searchParams, s = q.get("s");
  return run<unknown>(async () => { if (s === "links") return linksOf(id, u); if (s === "forms") return { forms: await formsOf(id, u) }; if (s === "entries") return { entries: await entriesOf(id, u, q.get("form") ?? "") }; throw bad("찾지 못했어요."); });
});
const k = z.string().min(1).max(64);
const Act = z.discriminatedUnion("do", [
  z.object({ do: z.literal("host"), name: z.string().max(60) }), z.object({ do: z.literal("unhost") }),
  z.object({ do: z.literal("link"), id: k.optional(), slug: z.string().max(60).optional(), url: z.string().min(1).max(2000) }), z.object({ do: z.literal("unlink"), id: k }),
  z.object({ do: z.literal("form"), name: z.string().max(60) }), z.object({ do: z.literal("notify"), id: k, on: z.boolean() }), z.object({ do: z.literal("unform"), id: k }), z.object({ do: z.literal("unentry"), id: k, entry: k }),
  z.object({ do: z.literal("maintenance"), on: z.boolean(), title: z.string().max(60).default(""), text: z.string().max(500).default(""), allowIps: z.array(z.string().max(60)).max(20).default([]) }), z.object({ do: z.literal("inspect") }),
]);
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser(), b = await body(req, Act); await rateLimit(`zone-apps:${u.id}`, 120, 600); if (b.do === "inspect") await rateLimit(`zone-inspect:${u.id}`, 20, 600);
  return (await run<unknown>(async () => { switch (b.do) {
    case "host": return openLinkHost(id, u, b.name); case "unhost": return closeLinkHost(id, u); case "link": return saveLink(id, u, b); case "unlink": return deleteLink(id, u, b.id);
    case "form": return createForm(id, u, b.name); case "notify": return updateForm(id, u, b.id, { notify: b.on }); case "unform": return deleteForm(id, u, b.id); case "unentry": return deleteEntry(id, u, b.id, b.entry);
    case "maintenance": return setMaintenance(id, u, b.on ? b : null); case "inspect": return inspect(id, u);
  } })) ?? { ok: true };
});
