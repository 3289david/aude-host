import { z } from "zod";
import { createSubdomain, addCustomDomain, checkSubdomain, autoBase } from "@aude/core/domains";
import { subdomainBases } from "@aude/core/cloudflare";
import { route, requireServer, body, rateLimit } from "@/lib/http";

/** 주소 이름을 쓸 수 있는지 미리 보기 (?name=…). 이름이 없으면 새 주소에 붙을 도메인 */
export const GET = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "network");
  const name = req.nextUrl.searchParams.get("name")?.slice(0, 63) ?? "", base = req.nextUrl.searchParams.get("base") ?? undefined;
  if (!name) return { base: autoBase() ?? subdomainBases()[0] ?? null };
  await rateLimit(`sub-check:${a.user.id}`, 60, 60);
  return checkSubdomain(name, base);
});

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "network");
  const b = await body(req, z.object({ type: z.enum(["SUBDOMAIN", "CUSTOM"]), name: z.string().min(1).max(253) }));
  if (b.type === "SUBDOMAIN") return { domain: await createSubdomain(a.server, b.name, a.user.id) };
  return addCustomDomain(a.server, b.name, a.user.id);
});
