import { z } from "zod";
import { subdomainBases } from "@aude/core/cloudflare";
import { listSites, createSite, addSubdomain, deleteSite, siteLimits, siteDnsTarget } from "@aude/core/sites";
import { route, requireUser, requireVerifiedUser, body } from "@/lib/http";

export const GET = route(async () => {
  const u = await requireUser();
  return { sites: await listSites(u.id), bases: subdomainBases(), dns: siteDnsTarget(), limits: siteLimits() };
});

const S = z.object({ name: z.string().min(2).max(40), sub: z.string().max(80).optional(), base: z.string().max(60).optional() });

export const POST = route(async (req) => {
  const u = await requireVerifiedUser();
  const b = await body(req, S);
  const site = await createSite(u.id, u.role === "ADMIN", b.name);
  if (b.sub) {
    try { await addSubdomain(site.id, u.id, u.role === "ADMIN", b.sub, b.base); }
    catch (e) { await deleteSite(site.id, u.id, true); throw e; }
  }
  return site;
});
