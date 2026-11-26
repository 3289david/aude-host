import { z } from "zod";
import { createSubdomain, addCustomDomain } from "@aude/core/domains";
import { route, requireServer, body } from "@/lib/http";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "network");
  const b = await body(req, z.object({ type: z.enum(["SUBDOMAIN", "CUSTOM"]), name: z.string().min(1).max(253) }));
  if (b.type === "SUBDOMAIN") return { domain: await createSubdomain(a.server, b.name, a.user.id) };
  return addCustomDomain(a.server, b.name, a.user.id);
});
